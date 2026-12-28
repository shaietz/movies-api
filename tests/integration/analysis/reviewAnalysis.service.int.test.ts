import { AnalysisError } from '../../../src/modules/analysis/analysis.types';
import { reviewAnalysisService as analysis } from '../../../src/modules/analysis/reviewAnalysis.service';
import { ReviewModel } from '../../../src/modules/reviews/review.model';
import { createUser } from '../../helpers/auth';
import { analyzerOutput, FakeAnalyzer } from '../../helpers/fakeAnalyzer';
import { createMovie, createReview } from '../../helpers/factories';

/** A review whose analysis is pending, as it is right after it is saved. */
async function pendingReview(text = 'Great acting.', rating = 8) {
  const movie = await createMovie();
  const { user } = await createUser();
  const review = await createReview({ movie: movie._id, user: user._id, rating, text });
  await ReviewModel.updateOne({ _id: review._id }, { analysis: analysis.pendingFor(text) });
  return String(review._id);
}

const storedAnalysis = async (id: string) => (await ReviewModel.findById(id).lean())!.analysis;

afterEach(async () => {
  await analysis.drain();
  analysis.useAnalyzer(undefined);
});

describe('reviewAnalysisService.run (integration)', () => {
  it('stores the result, with the mismatch computed from the rating', async () => {
    analysis.useAnalyzer(new FakeAnalyzer(analyzerOutput({ overallSentiment: 'positive' })));
    const id = await pendingReview('Great acting.', 2);

    await analysis.run(id);

    expect(await storedAnalysis(id)).toMatchObject({
      status: 'done',
      analyzer: 'llm-basic',
      model: 'fake-model',
      result: {
        aspects: { acting: { sentiment: 'positive', quote: 'Great acting.' } },
        overallSentiment: 'positive',
        mismatch: { isMismatch: true },
      },
      analyzedAt: expect.any(Date),
    });
  });

  it('passes the review text and rating to the analyzer', async () => {
    const analyzer = new FakeAnalyzer();
    analysis.useAnalyzer(analyzer);
    const id = await pendingReview('Weak plot.', 3);

    await analysis.run(id);

    expect(analyzer.calls).toEqual([{ text: 'Weak plot.', rating: 3 }]);
  });

  it('marks the analysis failed with the reason when the model fails, keeping the review', async () => {
    analysis.useAnalyzer(
      new FakeAnalyzer(new AnalysisError('MODEL_UNAVAILABLE', 'Ollama is down')),
    );
    const id = await pendingReview();

    await analysis.run(id);

    const review = await ReviewModel.findById(id).lean();
    expect(review!.text).toBe('Great acting.');
    expect(review!.analysis).toMatchObject({
      status: 'failed',
      failure: { code: 'MODEL_UNAVAILABLE', message: 'Ollama is down' },
    });
    expect(review!.analysis!.result).toBeUndefined();
  });

  it('marks an unexpected crash as an INTERNAL failure', async () => {
    analysis.useAnalyzer(new FakeAnalyzer(new TypeError('cannot read x of undefined')));
    const id = await pendingReview();

    await analysis.run(id);

    expect(await storedAnalysis(id)).toMatchObject({
      status: 'failed',
      failure: { code: 'INTERNAL' },
    });
  });

  it('drops a result computed for text that has changed since', async () => {
    let id = '';
    analysis.useAnalyzer(
      new FakeAnalyzer(async () => {
        // The author edits the review while the model is still thinking.
        await ReviewModel.updateOne(
          { _id: id },
          { text: 'Weak plot.', analysis: analysis.pendingFor('Weak plot.') },
        );
        return analyzerOutput();
      }),
    );
    id = await pendingReview('Great acting.');

    await analysis.run(id);

    expect(await storedAnalysis(id)).toMatchObject({
      status: 'pending',
      textHash: analysis.pendingFor('Weak plot.').textHash,
    });
  });

  it('uses the rating as it is when the analysis finishes', async () => {
    let id = '';
    analysis.useAnalyzer(
      new FakeAnalyzer(async () => {
        await ReviewModel.updateOne({ _id: id }, { rating: 9 });
        return analyzerOutput({ overallSentiment: 'negative' });
      }),
    );
    id = await pendingReview('Weak plot.', 2);

    await analysis.run(id);

    expect((await storedAnalysis(id))!.result!.mismatch).toMatchObject({ isMismatch: true });
  });

  it('does nothing for a review whose analysis is not pending', async () => {
    const analyzer = new FakeAnalyzer();
    analysis.useAnalyzer(analyzer);
    const id = await pendingReview();
    await analysis.run(id);

    await analysis.run(id);

    expect(analyzer.calls).toHaveLength(1);
  });
});

describe('reviewAnalysisService.recomputeMismatch (integration)', () => {
  it('updates only the mismatch, without calling the analyzer', async () => {
    const analyzer = new FakeAnalyzer(analyzerOutput({ overallSentiment: 'positive' }));
    analysis.useAnalyzer(analyzer);
    const id = await pendingReview('Great acting.', 8);
    await analysis.run(id);
    expect((await storedAnalysis(id))!.result!.mismatch!.isMismatch).toBe(false);

    await ReviewModel.updateOne({ _id: id }, { rating: 1 });
    await analysis.recomputeMismatch(id);

    const stored = await storedAnalysis(id);
    expect(stored!.result!.mismatch!.isMismatch).toBe(true);
    expect(stored!.result!.aspects!.acting!.sentiment).toBe('positive');
    expect(analyzer.calls).toHaveLength(1);
  });
});

describe('reviewAnalysisService.schedule / resumePending / retryFailed (integration)', () => {
  it('schedule() analyses in the background', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const id = await pendingReview();

    analysis.schedule(id);
    await analysis.drain();

    expect((await storedAnalysis(id))!.status).toBe('done');
  });

  it('resumePending() picks up analyses left pending, e.g. after a restart', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const a = await pendingReview();
    const b = await pendingReview();

    expect(await analysis.resumePending()).toBe(2);
    await analysis.drain();

    expect((await storedAnalysis(a))!.status).toBe('done');
    expect((await storedAnalysis(b))!.status).toBe('done');
  });

  it('retryFailed() analyses failed reviews again', async () => {
    analysis.useAnalyzer(new FakeAnalyzer(new AnalysisError('TIMEOUT', 'slow')));
    const id = await pendingReview();
    await analysis.run(id);
    expect((await storedAnalysis(id))!.status).toBe('failed');

    analysis.useAnalyzer(new FakeAnalyzer());
    expect(await analysis.retryFailed()).toBe(1);
    await analysis.drain();

    const stored = await storedAnalysis(id);
    expect(stored!.status).toBe('done');
    expect(stored!.failure).toBeUndefined();
  });

  it('retryFailed({ includeMissing }) also analyses reviews that never had one', async () => {
    analysis.useAnalyzer(new FakeAnalyzer());
    const movie = await createMovie();
    const { user } = await createUser();
    const old = await createReview({ movie: movie._id, user: user._id, text: 'Old review.' });

    expect(await analysis.retryFailed({ includeMissing: true })).toBe(1);
    await analysis.drain();

    expect((await storedAnalysis(String(old._id)))!.status).toBe('done');
  });
});
