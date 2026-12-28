import { ReviewModel } from '../../../src/modules/reviews/review.model';
import { createUser } from '../../helpers/auth';
import { createMovie, createReview } from '../../helpers/factories';

const notMentioned = { sentiment: 'not_mentioned', quote: null };

function doneAnalysis() {
  return {
    status: 'done',
    analyzer: 'llm-basic',
    model: 'qwen2.5:7b',
    textHash: 'abc123',
    analyzedAt: new Date('2026-12-28T10:00:00Z'),
    result: {
      aspects: {
        acting: { sentiment: 'positive', quote: 'The cast is superb.' },
        plot: { sentiment: 'negative', quote: 'The plot drags.' },
        directing: notMentioned,
        cinematography: notMentioned,
        music: notMentioned,
      },
      spoiler: { isSpoiler: false, reason: 'No plot details are revealed.' },
      overallSentiment: 'mixed',
      mismatch: { isMismatch: false, reason: 'A rating of 6/10 fits mixed text.' },
    },
  };
}

async function newReview() {
  const movie = await createMovie();
  const { user } = await createUser();
  return createReview({ movie: movie._id, user: user._id, rating: 6, text: 'Some text' });
}

describe('Review.analysis (integration)', () => {
  it('is absent on a review that has not been analysed', async () => {
    const review = await newReview();
    expect(review.toJSON().analysis).toBeUndefined();
  });

  it('stores and reads back a finished analysis', async () => {
    const review = await newReview();
    await ReviewModel.updateOne({ _id: review._id }, { analysis: doneAnalysis() });

    const stored = (await ReviewModel.findById(review._id))!.toJSON().analysis!;
    expect(stored).toMatchObject({
      status: 'done',
      analyzer: 'llm-basic',
      model: 'qwen2.5:7b',
      result: {
        aspects: { acting: { sentiment: 'positive', quote: 'The cast is superb.' } },
        overallSentiment: 'mixed',
        mismatch: { isMismatch: false },
      },
    });
  });

  it('keeps the text hash internal (not in the JSON response)', async () => {
    const review = await newReview();
    await ReviewModel.updateOne({ _id: review._id }, { analysis: doneAnalysis() });

    const json = (await ReviewModel.findById(review._id))!.toJSON();
    expect(json.analysis).not.toHaveProperty('textHash');
    expect((await ReviewModel.findById(review._id).lean())!.analysis!.textHash).toBe('abc123');
  });

  it('stores a failed analysis with its reason and no result', async () => {
    const review = await newReview();
    review.set('analysis', {
      status: 'failed',
      analyzer: 'llm-basic',
      textHash: 'abc123',
      failure: { code: 'MODEL_UNAVAILABLE', message: 'Ollama is not running' },
    });
    await review.save();

    const stored = (await ReviewModel.findById(review._id))!.toJSON().analysis!;
    expect(stored).toMatchObject({
      status: 'failed',
      failure: { code: 'MODEL_UNAVAILABLE', message: 'Ollama is not running' },
    });
    expect(stored.result).toBeUndefined();
  });

  it.each([
    ['an unknown status', { status: 'done-ish' }],
    ['an unknown analyzer', { analyzer: 'gpt' }],
  ])('rejects %s', async (_label, override) => {
    const review = await newReview();
    review.set('analysis', { ...doneAnalysis(), ...override });
    await expect(review.save()).rejects.toThrow();
  });

  it('rejects an unknown aspect sentiment', async () => {
    const review = await newReview();
    const analysis = doneAnalysis();
    analysis.result.aspects.music = { sentiment: 'loud', quote: null };
    review.set('analysis', analysis);
    await expect(review.save()).rejects.toThrow();
  });
});
