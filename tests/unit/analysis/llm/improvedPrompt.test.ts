import {
  analyzerOutputSchema,
  ASPECTS,
  type AnalyzerOutput,
} from '../../../../src/modules/analysis/analysis.schema';
import { LlmReviewAnalyzer } from '../../../../src/modules/analysis/llm/llmReview.analyzer';
import { basicPrompt } from '../../../../src/modules/analysis/llm/prompts/basic.prompt';
import { IMPROVED_EXAMPLES } from '../../../../src/modules/analysis/llm/prompts/improved.examples';
import { improvedPrompt } from '../../../../src/modules/analysis/llm/prompts/improved.prompt';
import { FakeLlmClient } from '../../../helpers/fakeLlmClient';

const TEXT = 'The cast is superb.';
const messages = improvedPrompt.buildMessages(TEXT);

describe('improvedPrompt', () => {
  it('extends the basic instructions with analysis steps', () => {
    const basicSystem = basicPrompt.buildMessages(TEXT)[0].content;
    expect(messages[0].role).toBe('system');
    expect(messages[0].content.startsWith(basicSystem)).toBe(true);
    expect(messages[0].content).toContain('Work through these steps');
  });

  it('shows every example as a review followed by its JSON answer', () => {
    const turns = messages.slice(1, -1);
    expect(turns).toHaveLength(IMPROVED_EXAMPLES.length * 2);
    IMPROVED_EXAMPLES.forEach(({ review, output }, i) => {
      expect(turns[i * 2]).toEqual({ role: 'user', content: review });
      expect(turns[i * 2 + 1].role).toBe('assistant');
      expect(JSON.parse(turns[i * 2 + 1].content)).toEqual(output);
    });
  });

  it('ends with the review alone, and mentions it nowhere else', () => {
    expect(messages.at(-1)).toEqual({ role: 'user', content: TEXT });
    expect(messages.filter((m) => m.content.includes(TEXT))).toHaveLength(1);
  });

  it('builds a fresh list each time, so requests cannot affect each other', () => {
    const first = improvedPrompt.buildMessages('one');
    first.push({ role: 'user', content: 'extra' });
    expect(improvedPrompt.buildMessages('one')).toHaveLength(first.length - 1);
  });
});

describe('IMPROVED_EXAMPLES', () => {
  it.each(IMPROVED_EXAMPLES.map((e) => [e.covers, e] as const))(
    'has a valid answer with exact quotes for: %s',
    (_covers, { review, output }) => {
      expect(analyzerOutputSchema.parse(output)).toEqual(output);
      for (const aspect of ASPECTS) {
        const { quote } = output.aspects[aspect];
        if (quote !== null) expect(review).toContain(quote);
      }
    },
  );

  it.each(['mixed opinions', 'sarcasm', 'hidden spoiler', 'rating that contradicts'])(
    'covers %s',
    (hardCase) => {
      expect(IMPROVED_EXAMPLES.some((e) => e.covers.includes(hardCase))).toBe(true);
    },
  );
});

describe('LlmReviewAnalyzer with the improved prompt', () => {
  it('drops an aspect whose quote was copied from an example', async () => {
    const leaked: AnalyzerOutput = {
      ...IMPROVED_EXAMPLES[2].output,
      spoiler: { isSpoiler: false, reason: 'No plot details.' },
    };
    const llm = FakeLlmClient.answering(leaked);
    const output = await new LlmReviewAnalyzer(llm, improvedPrompt).analyze({
      text: TEXT,
      rating: 8,
    });

    expect(output.aspects.directing).toEqual({ sentiment: 'not_mentioned', quote: null });
    expect(llm.calls[0].messages).toEqual(messages);
  });
});
