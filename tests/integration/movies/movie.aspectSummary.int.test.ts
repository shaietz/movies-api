import { AnalysisError } from '../../../src/modules/analysis/analysis.types';
import { reviewAnalysisService as analysis } from '../../../src/modules/analysis/reviewAnalysis.service';
import { MovieModel } from '../../../src/modules/movies/movie.model';
import { reviewsService } from '../../../src/modules/reviews/reviews.service';
import { usersService } from '../../../src/modules/users/users.service';
import { createAdmin, createUser } from '../../helpers/auth';
import { analyzerOutput, FakeAnalyzer } from '../../helpers/fakeAnalyzer';
import { createMovie } from '../../helpers/factories';

const panned = analyzerOutput({
  aspects: { ...analyzerOutput().aspects, acting: { sentiment: 'negative', quote: 'Bad.' } },
  overallSentiment: 'negative',
});

/** Praises the acting unless the text says "bad". */
const fakeByText = () =>
  new FakeAnalyzer(async ({ text }) => (text.includes('bad') ? panned : analyzerOutput()));

async function reviewer() {
  const { user } = await createUser();
  return { id: user.id as string, role: user.role };
}

const summaryOf = async (movieId: string) =>
  (await MovieModel.findById(movieId).lean())!.aspectSummary;

afterEach(async () => {
  await analysis.drain();
  analysis.useAnalyzer(undefined);
});

describe('Movie.aspectSummary (integration)', () => {
  it('starts empty', async () => {
    const movie = await createMovie();
    expect(await summaryOf(movie.id)).toMatchObject({
      analyzedCount: 0,
      spoilerCount: 0,
      aspects: { acting: { positive: 0, negative: 0, mixed: 0 } },
    });
  });

  it('counts each review once its analysis is done', async () => {
    analysis.useAnalyzer(fakeByText());
    const movie = await createMovie();
    const [a, b, c] = [await reviewer(), await reviewer(), await reviewer()];

    await reviewsService.create(movie.id, { rating: 9, text: 'Loved it.' }, a.id);
    await reviewsService.create(movie.id, { rating: 8, text: 'Great.' }, b.id);
    await reviewsService.create(movie.id, { rating: 2, text: 'So bad.' }, c.id);
    expect((await summaryOf(movie.id))!.analyzedCount).toBe(0);

    await analysis.drain();
    expect(await summaryOf(movie.id)).toMatchObject({
      analyzedCount: 3,
      aspects: { acting: { positive: 2, negative: 1, mixed: 0 } },
    });
  });

  it('leaves out reviews whose analysis failed', async () => {
    analysis.useAnalyzer(new FakeAnalyzer(new AnalysisError('TIMEOUT', 'slow')));
    const movie = await createMovie();
    await reviewsService.create(movie.id, { rating: 9, text: 'Loved it.' }, (await reviewer()).id);
    await analysis.drain();

    expect((await summaryOf(movie.id))!.analyzedCount).toBe(0);
  });

  it('follows an edited text: out while pending, back in with the new result', async () => {
    analysis.useAnalyzer(fakeByText());
    const movie = await createMovie();
    const actor = await reviewer();
    const review = await reviewsService.create(
      movie.id,
      { rating: 9, text: 'Loved it.' },
      actor.id,
    );
    await analysis.drain();

    await reviewsService.update(review.id, { text: 'Actually bad.' }, actor);
    expect((await summaryOf(movie.id))!.analyzedCount).toBe(0);

    await analysis.drain();
    expect((await summaryOf(movie.id))!.aspects!.acting).toMatchObject({
      positive: 0,
      negative: 1,
    });
  });

  it('drops a deleted review', async () => {
    analysis.useAnalyzer(fakeByText());
    const movie = await createMovie();
    const actor = await reviewer();
    const review = await reviewsService.create(
      movie.id,
      { rating: 9, text: 'Loved it.' },
      actor.id,
    );
    await analysis.drain();

    await reviewsService.remove(review.id, actor);

    expect((await summaryOf(movie.id))!.analyzedCount).toBe(0);
  });

  it("drops a deleted user's reviews", async () => {
    analysis.useAnalyzer(fakeByText());
    const movie = await createMovie();
    const actor = await reviewer();
    await reviewsService.create(movie.id, { rating: 9, text: 'Loved it.' }, actor.id);
    await analysis.drain();
    const { user: admin } = await createAdmin();

    await usersService.remove(actor.id, admin.id);

    expect((await summaryOf(movie.id))!.analyzedCount).toBe(0);
  });

  it('counts spoilers', async () => {
    analysis.useAnalyzer(
      new FakeAnalyzer(
        analyzerOutput({ spoiler: { isSpoiler: true, reason: 'Reveals the end.' } }),
      ),
    );
    const movie = await createMovie();
    await reviewsService.create(movie.id, { rating: 9, text: 'He dies.' }, (await reviewer()).id);
    await analysis.drain();

    expect((await summaryOf(movie.id))!.spoilerCount).toBe(1);
  });
});
