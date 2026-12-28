import { GOLDEN_SET } from '../../../eval/dataset/golden';
import { predict } from '../../../eval/promptfoo/provider';
import { FakeLlmClient } from '../../helpers/fakeLlmClient';

const none = { sentiment: 'not_mentioned', quote: null };
const review = GOLDEN_SET[0];
const answer = (quote: string) => ({
  aspects: {
    acting: { sentiment: 'positive', quote },
    plot: none,
    directing: none,
    cinematography: none,
    music: none,
  },
  spoiler: { isSpoiler: false, reason: 'None.' },
  overallSentiment: 'positive',
});

describe('eval predict', () => {
  it('records a valid first answer', async () => {
    const llm = FakeLlmClient.answering(answer(review.text));
    expect(await predict('llm-basic', review.id, llm)).toMatchObject({
      reviewId: review.id,
      modelCalls: 1,
      firstAnswerValid: true,
      quotes: { total: 1, found: 1 },
      error: null,
    });
  });

  it('counts invented quotes, although the analyzer drops them', async () => {
    const result = await predict(
      'llm-basic',
      review.id,
      FakeLlmClient.answering(answer('made up')),
    );
    expect(result.quotes).toEqual({ total: 1, found: 0 });
    expect(result.output!.aspects.acting.sentiment).toBe('not_mentioned');
  });

  it('records an answer that needed the retry', async () => {
    const llm = new FakeLlmClient(['nope', answer(review.text)]);
    expect(await predict('llm-basic', review.id, llm)).toMatchObject({
      modelCalls: 2,
      firstAnswerValid: false,
      quotes: { total: 1, found: 1 },
    });
  });

  it('records a failure instead of throwing', async () => {
    const result = await predict('llm-basic', review.id, FakeLlmClient.failing('TIMEOUT', 'slow'));
    expect(result).toMatchObject({ output: null, error: 'slow' });
  });

  it('marks the model fields as not applicable for the rules', async () => {
    const result = await predict('rules', review.id, FakeLlmClient.answering({}));
    expect(result).toMatchObject({ modelCalls: 0, firstAnswerValid: null });
  });
});
