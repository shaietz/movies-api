import {
  analyzerOutputJsonSchema,
  analyzerOutputSchema,
  type AnalyzerOutput,
} from '../../../../src/modules/analysis/analysis.schema';
import { AnalysisError } from '../../../../src/modules/analysis/analysis.types';
import { LlmReviewAnalyzer } from '../../../../src/modules/analysis/llm/llmReview.analyzer';
import { basicPrompt } from '../../../../src/modules/analysis/llm/prompts/basic.prompt';
import { FakeLlmClient, type FakeStep } from '../../../helpers/fakeLlmClient';

const TEXT = 'The cast is superb. The plot drags.';
const NOT_MENTIONED = { sentiment: 'not_mentioned', quote: null } as const;

function answer(aspects: Partial<AnalyzerOutput['aspects']> = {}): AnalyzerOutput {
  return {
    aspects: {
      acting: { sentiment: 'positive', quote: 'The cast is superb.' },
      plot: { sentiment: 'negative', quote: 'The plot drags.' },
      directing: NOT_MENTIONED,
      cinematography: NOT_MENTIONED,
      music: NOT_MENTIONED,
      ...aspects,
    },
    spoiler: { isSpoiler: false, reason: 'No plot details are revealed.' },
    overallSentiment: 'mixed',
  };
}

const inventedQuote = () =>
  answer({ plot: { sentiment: 'negative', quote: 'The story is a disaster.' } });

function setup(...steps: FakeStep[]) {
  const llm = new FakeLlmClient(steps);
  const analyzer = new LlmReviewAnalyzer(llm, basicPrompt);
  return { llm, analyze: (text = TEXT, rating = 6) => analyzer.analyze({ text, rating }) };
}

describe('LlmReviewAnalyzer', () => {
  it('returns a valid answer after a single call', async () => {
    const { llm, analyze } = setup(answer());
    expect(await analyze()).toEqual(answer());
    expect(llm.calls).toHaveLength(1);
  });

  it('sends the prompt for the review and the JSON schema', async () => {
    const { llm, analyze } = setup(answer());
    await analyze();
    expect(llm.calls[0]).toEqual({
      messages: basicPrompt.buildMessages(TEXT),
      schema: analyzerOutputJsonSchema(),
    });
  });

  it.each(['', '  \n'])('does not call the model for a review without text (%j)', async (text) => {
    const { llm, analyze } = setup(answer());
    const output = await analyze(text);
    expect(llm.calls).toHaveLength(0);
    expect(analyzerOutputSchema.parse(output)).toEqual(output);
    expect(output.overallSentiment).toBe('neutral');
  });

  describe('invalid answers', () => {
    it.each([
      ['broken JSON', '{"aspects": ', 'not valid JSON'],
      [
        'a missing field',
        JSON.stringify({ ...answer(), overallSentiment: undefined }),
        'overallSentiment',
      ],
      [
        'a mentioned aspect without a quote',
        JSON.stringify(answer({ music: { sentiment: 'positive', quote: null } })),
        'aspects.music.quote',
      ],
    ])('retries once after %s and tells the model what was wrong', async (_label, bad, problem) => {
      const { llm, analyze } = setup(bad, answer());
      expect(await analyze()).toEqual(answer());
      expect(llm.calls).toHaveLength(2);

      const { messages } = llm.calls[1];
      expect(messages.slice(0, 2)).toEqual(basicPrompt.buildMessages(TEXT));
      expect(messages[2]).toEqual({ role: 'assistant', content: bad });
      expect(messages[3].role).toBe('user');
      expect(messages[3].content).toContain(problem);
    });

    it('retries when the client reports an empty answer', async () => {
      const { llm, analyze } = setup(new AnalysisError('INVALID_OUTPUT', 'empty'), answer());
      expect(await analyze()).toEqual(answer());
      expect(llm.calls[1].messages).toEqual(basicPrompt.buildMessages(TEXT));
    });

    it('fails with INVALID_OUTPUT when both answers are empty', async () => {
      const { llm, analyze } = setup(new AnalysisError('INVALID_OUTPUT', 'empty'));
      await expect(analyze()).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
      expect(llm.calls).toHaveLength(2);
    });

    it('fails with INVALID_OUTPUT after the second invalid answer', async () => {
      const { llm, analyze } = setup('nope', '{}', answer());
      await expect(analyze()).rejects.toMatchObject({
        name: 'AnalysisError',
        code: 'INVALID_OUTPUT',
      });
      expect(llm.calls).toHaveLength(2);
    });
  });

  describe('quote check', () => {
    it('stores the wording of the review, not of the model', async () => {
      const { analyze } = setup(
        answer({ acting: { sentiment: 'positive', quote: '"the cast is SUPERB"' } }),
      );
      expect((await analyze()).aspects.acting.quote).toBe('The cast is superb');
    });

    it('retries when a quote is not in the review', async () => {
      const { llm, analyze } = setup(inventedQuote(), answer());
      expect(await analyze()).toEqual(answer());
      expect(llm.calls[1].messages[3].content).toContain('aspects.plot.quote');
    });

    it.each([
      ['the retry invents a quote too', inventedQuote()],
      ['the retry is invalid', 'nope'],
      ['the retry is empty', new AnalysisError('INVALID_OUTPUT', 'empty')],
      ['the retry fails', new AnalysisError('TIMEOUT', 'Too slow')],
    ])('drops only the unsupported aspect when %s', async (_label, second) => {
      const { llm, analyze } = setup(inventedQuote(), second);
      const output = await analyze();
      expect(output).toEqual(answer({ plot: NOT_MENTIONED }));
      expect(analyzerOutputSchema.parse(output)).toEqual(output);
      expect(llm.calls).toHaveLength(2);
    });
  });

  describe('model errors', () => {
    it.each(['MODEL_UNAVAILABLE', 'TIMEOUT'] as const)(
      'passes on %s without a retry',
      async (code) => {
        const error = new AnalysisError(code, 'No answer');
        const { llm, analyze } = setup(error);
        await expect(analyze()).rejects.toBe(error);
        expect(llm.calls).toHaveLength(1);
      },
    );

    it('wraps an unexpected client error in an AnalysisError', async () => {
      const cause = new Error('socket hang up');
      const { analyze } = setup(cause);
      await expect(analyze()).rejects.toMatchObject({ code: 'MODEL_UNAVAILABLE', cause });
    });
  });
});

describe('basicPrompt', () => {
  it('tells the model to rely on the review alone', () => {
    expect(basicPrompt.buildMessages(TEXT)[0].content).toContain('Use only the review text');
  });

  it('keeps the instructions and the review in separate messages', () => {
    const [system, user] = basicPrompt.buildMessages(TEXT);
    expect(system.role).toBe('system');
    expect(system.content).not.toContain(TEXT);
    expect(user).toEqual({ role: 'user', content: TEXT });
  });
});
