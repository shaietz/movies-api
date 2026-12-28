import { reviewAnalysisService as analysis } from '../../../src/modules/analysis/reviewAnalysis.service';
import { createUser } from '../../helpers/auth';
import { analyzerOutput, FakeAnalyzer } from '../../helpers/fakeAnalyzer';
import { createMovie } from '../../helpers/factories';
import { api, bearer } from '../../helpers/request';

afterEach(() => analysis.useAnalyzer(undefined));

describe('Movies API: aspect summary', () => {
  it('GET /api/movies/:id shows the aspect summary of the analysed reviews', async () => {
    const panned = analyzerOutput({
      aspects: { ...analyzerOutput().aspects, acting: { sentiment: 'negative', quote: 'Bad.' } },
    });
    analysis.useAnalyzer(
      new FakeAnalyzer(async ({ text }) => (text.includes('Bad') ? panned : analyzerOutput())),
    );
    const movie = await createMovie();
    for (const text of ['Great acting.', 'Superb cast.', 'Bad acting.']) {
      const { token } = await createUser();
      await api()
        .post(`/api/movies/${movie.id}/reviews`)
        .set(bearer(token))
        .send({ rating: 7, text });
    }
    await analysis.drain();

    const res = await api().get(`/api/movies/${movie.id}`);

    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({
      reviewCount: 3,
      aspectSummary: {
        analyzedCount: 3,
        spoilerCount: 0,
        aspects: {
          acting: { positive: 2, negative: 1, mixed: 0 },
          plot: { positive: 0, negative: 0, mixed: 0 },
        },
      },
    });
  });

  it('a movie without reviews shows an empty summary', async () => {
    const movie = await createMovie();

    const res = await api().get(`/api/movies/${movie.id}`);

    expect(res.body.movie.aspectSummary).toMatchObject({ analyzedCount: 0, spoilerCount: 0 });
    expect(Object.keys(res.body.movie.aspectSummary.aspects).sort()).toEqual([
      'acting',
      'cinematography',
      'directing',
      'music',
      'plot',
    ]);
  });
});
