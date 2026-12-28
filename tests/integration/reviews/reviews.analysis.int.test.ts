import { AnalysisError } from '../../../src/modules/analysis/analysis.types';
import { reviewAnalysisService as analysis } from '../../../src/modules/analysis/reviewAnalysis.service';
import { ReviewModel } from '../../../src/modules/reviews/review.model';
import { reviewsService } from '../../../src/modules/reviews/reviews.service';
import { createUser } from '../../helpers/auth';
import { analyzerOutput, FakeAnalyzer } from '../../helpers/fakeAnalyzer';
import { createMovie } from '../../helpers/factories';

async function author() {
  const { user } = await createUser();
  return { id: user.id as string, role: user.role };
}

const storedAnalysis = async (id: string) => (await ReviewModel.findById(id).lean())!.analysis;

afterEach(async () => {
  await analysis.drain();
  analysis.useAnalyzer(undefined);
});

describe('reviews: analysis on save (integration)', () => {
  it('saves the review at once with a pending analysis, then analyses it in the background', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const movie = await createMovie();
    const actor = await author();

    const review = await reviewsService.create(
      movie.id,
      { rating: 8, text: 'Great acting.' },
      actor.id,
    );

    expect(review.toJSON().analysis).toMatchObject({ status: 'pending' });
    await analysis.drain();
    expect(await storedAnalysis(review.id)).toMatchObject({
      status: 'done',
      result: { aspects: { acting: { sentiment: 'positive' } } },
    });
  });

  it('keeps the review when the model is down', async () => {
    analysis.useAnalyzer(
      new FakeAnalyzer(new AnalysisError('MODEL_UNAVAILABLE', 'Ollama is down')),
    );
    const movie = await createMovie();
    const actor = await author();

    const review = await reviewsService.create(
      movie.id,
      { rating: 8, text: 'Great acting.' },
      actor.id,
    );
    await analysis.drain();

    const stored = await ReviewModel.findById(review.id).lean();
    expect(stored).toMatchObject({ rating: 8, text: 'Great acting.' });
    expect(stored!.analysis).toMatchObject({
      status: 'failed',
      failure: { code: 'MODEL_UNAVAILABLE' },
    });
  });

  it('analyses again when the text is edited', async () => {
    const analyzer = new FakeAnalyzer(async ({ text }) =>
      analyzerOutput({
        aspects: {
          ...analyzerOutput().aspects,
          plot: text.includes('plot')
            ? { sentiment: 'negative', quote: 'Weak plot.' }
            : { sentiment: 'not_mentioned', quote: null },
        },
      }),
    );
    analysis.useAnalyzer(analyzer);
    const movie = await createMovie();
    const actor = await author();
    const review = await reviewsService.create(
      movie.id,
      { rating: 6, text: 'Great acting.' },
      actor.id,
    );
    await analysis.drain();

    const updated = await reviewsService.update(review.id, { text: 'Weak plot.' }, actor);

    expect(updated.toJSON().analysis).toMatchObject({ status: 'pending' });
    await analysis.drain();
    expect(analyzer.calls.map((c) => c.text)).toEqual(['Great acting.', 'Weak plot.']);
    expect(await storedAnalysis(review.id)).toMatchObject({
      status: 'done',
      result: { aspects: { plot: { sentiment: 'negative' } } },
    });
  });

  it('only recomputes the mismatch when just the rating is edited', async () => {
    const analyzer = new FakeAnalyzer(analyzerOutput({ overallSentiment: 'positive' }));
    analysis.useAnalyzer(analyzer);
    const movie = await createMovie();
    const actor = await author();
    const review = await reviewsService.create(
      movie.id,
      { rating: 8, text: 'Great acting.' },
      actor.id,
    );
    await analysis.drain();

    const updated = await reviewsService.update(review.id, { rating: 2 }, actor);

    expect(updated.toJSON().analysis).toMatchObject({
      status: 'done',
      result: { mismatch: { isMismatch: true } },
    });
    await analysis.drain();
    expect(analyzer.calls).toHaveLength(1);
  });

  it('does not analyse again when an edit leaves the text the same', async () => {
    const analyzer = new FakeAnalyzer();
    analysis.useAnalyzer(analyzer);
    const movie = await createMovie();
    const actor = await author();
    const review = await reviewsService.create(
      movie.id,
      { rating: 8, text: 'Great acting.' },
      actor.id,
    );
    await analysis.drain();

    await reviewsService.update(review.id, { text: 'Great acting.' }, actor);
    await analysis.drain();

    expect(analyzer.calls).toHaveLength(1);
  });
});
