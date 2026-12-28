import { AnalysisError } from '../../../src/modules/analysis/analysis.types';
import { reviewAnalysisService as analysis } from '../../../src/modules/analysis/reviewAnalysis.service';
import { createUser } from '../../helpers/auth';
import { FakeAnalyzer } from '../../helpers/fakeAnalyzer';
import { createMovie } from '../../helpers/factories';
import { api, bearer } from '../../helpers/request';

afterEach(() => analysis.useAnalyzer(undefined));

async function postReview(body: object) {
  const movie = await createMovie();
  const { token } = await createUser();
  const res = await api().post(`/api/movies/${movie.id}/reviews`).set(bearer(token)).send(body);
  return { res, token, movieId: movie.id as string };
}

describe('Reviews API: analysis', () => {
  it('POST -> 201 with a pending analysis, and GET shows the result once it is done', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());

    const { res } = await postReview({ rating: 8, text: 'Great acting.' });

    expect(res.status).toBe(201);
    expect(res.body.review.analysis).toEqual({ status: 'pending', analyzer: 'llm-basic' });

    await analysis.drain();
    const details = await api().get(`/api/reviews/${res.body.review.id}`);
    expect(details.body.review.analysis).toMatchObject({
      status: 'done',
      analyzer: 'llm-basic',
      model: 'fake-model',
      result: {
        aspects: { acting: { sentiment: 'positive', quote: 'Great acting.' } },
        spoiler: { isSpoiler: false },
        mismatch: { isMismatch: false },
      },
    });
    expect(details.body.review.analysis).not.toHaveProperty('textHash');
  });

  it('POST -> 201 even when the model is down; the analysis shows why it failed', async () => {
    analysis.useAnalyzer(
      new FakeAnalyzer(new AnalysisError('MODEL_UNAVAILABLE', 'Ollama is down')),
    );

    const { res } = await postReview({ rating: 8, text: 'Great acting.' });

    expect(res.status).toBe(201);
    await analysis.drain();
    const details = await api().get(`/api/reviews/${res.body.review.id}`);
    expect(details.body.review).toMatchObject({
      rating: 8,
      text: 'Great acting.',
      analysis: { status: 'failed', failure: { code: 'MODEL_UNAVAILABLE' } },
    });
  });

  it('PATCH of the text -> 200 with the analysis pending again', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const { res, token } = await postReview({ rating: 8, text: 'Great acting.' });
    await analysis.drain();

    const patched = await api()
      .patch(`/api/reviews/${res.body.review.id}`)
      .set(bearer(token))
      .send({ text: 'Weak plot.' });

    expect(patched.status).toBe(200);
    expect(patched.body.review.analysis.status).toBe('pending');
  });

  it("the movie's review list shows each review's analysis", async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const { movieId } = await postReview({ rating: 8, text: 'Great acting.' });
    await analysis.drain();

    const list = await api().get(`/api/movies/${movieId}/reviews`);

    expect(list.body.data[0].analysis.status).toBe('done');
  });
});
