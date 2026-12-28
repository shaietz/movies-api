import {
  analyzerOutputJsonSchema,
  analyzerOutputSchema,
  ASPECTS,
  type AnalyzerOutput,
} from '../analysis.schema';
import {
  AnalysisError,
  type AnalyzeInput,
  type AnalyzerName,
  type ReviewAnalyzer,
} from '../analysis.types';
import type { LlmClient, LlmMessage } from './llmClient';
import type { PromptStrategy } from './prompts/promptStrategy';
import { findQuote } from './quotes';

/** The first call, plus one retry when the answer is invalid. */
const MAX_ATTEMPTS = 2;

interface CheckedAnswer {
  /** Present when the answer matches the schema. Holds only quotes found in the review. */
  output?: AnalyzerOutput;
  /** What is wrong with the answer, in words the model can act on. Empty when it is valid. */
  problems: string[];
}

const NO_TEXT_OUTPUT: AnalyzerOutput = {
  aspects: {
    acting: { sentiment: 'not_mentioned', quote: null },
    plot: { sentiment: 'not_mentioned', quote: null },
    directing: { sentiment: 'not_mentioned', quote: null },
    cinematography: { sentiment: 'not_mentioned', quote: null },
    music: { sentiment: 'not_mentioned', quote: null },
  },
  spoiler: { isSpoiler: false, reason: 'The review has no text.' },
  overallSentiment: 'neutral',
};

function parseJson(raw: string): { value?: unknown; ok: boolean } {
  try {
    return { value: JSON.parse(raw), ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Checks an answer against the schema and its quotes against the review. An aspect whose
 * quote isn't in the review has no evidence, so in `output` it becomes not_mentioned.
 */
function checkAnswer(raw: string, text: string): CheckedAnswer {
  const json = parseJson(raw);
  if (!json.ok) return { problems: ['The answer is not valid JSON.'] };

  const parsed = analyzerOutputSchema.safeParse(json.value);
  if (!parsed.success) {
    return { problems: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  }

  const problems: string[] = [];
  const aspects = { ...parsed.data.aspects };
  for (const aspect of ASPECTS) {
    const { sentiment, quote } = aspects[aspect];
    if (quote === null) continue;
    const found = findQuote(text, quote);
    if (found === null) {
      problems.push(`aspects.${aspect}.quote: this passage does not appear in the review.`);
      aspects[aspect] = { sentiment: 'not_mentioned', quote: null };
    } else {
      aspects[aspect] = { sentiment, quote: found };
    }
  }
  return { output: { ...parsed.data, aspects }, problems };
}

/** At temperature 0 an identical request gets an identical answer, so say what was wrong. */
function retryMessages(raw: string, problems: string[]): LlmMessage[] {
  return [
    { role: 'assistant', content: raw },
    {
      role: 'user',
      content:
        'Your answer has these problems:\n' +
        problems.map((problem) => `- ${problem}`).join('\n') +
        '\nAnalyze the same review again and answer with the complete corrected JSON.',
    },
  ];
}

/** Versions B and C: a single call to the model. They differ only in the prompt strategy. */
export class LlmReviewAnalyzer implements ReviewAnalyzer {
  readonly name: AnalyzerName;
  readonly model: string;

  constructor(
    private readonly client: LlmClient,
    private readonly prompt: PromptStrategy,
  ) {
    this.name = prompt.name;
    this.model = client.model;
  }

  async analyze({ text }: AnalyzeInput): Promise<AnalyzerOutput> {
    // Nothing to analyze: don't pay for a call, or give the model a chance to invent.
    if (text.trim() === '') return structuredClone(NO_TEXT_OUTPUT);

    const schema = analyzerOutputJsonSchema();
    const prompt = this.prompt.buildMessages(text);
    let messages = prompt;
    let problems: string[] = [];
    /** A schema-valid answer with its unsupported aspects removed, if the retry is no better. */
    let fallback: AnalyzerOutput | undefined;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let raw: string;
      try {
        raw = await this.client.complete({ messages, schema });
      } catch (err) {
        // The client reports an empty answer this way. There is nothing to correct: ask again.
        if (err instanceof AnalysisError && err.code === 'INVALID_OUTPUT') {
          problems = [err.message];
          continue;
        }
        if (fallback) return fallback;
        if (err instanceof AnalysisError) throw err;
        throw new AnalysisError('MODEL_UNAVAILABLE', 'The call to the model failed', err);
      }

      const answer = checkAnswer(raw, text);
      if (answer.output && answer.problems.length === 0) return answer.output;

      fallback = answer.output ?? fallback;
      problems = answer.problems;
      messages = [...prompt, ...retryMessages(raw, problems)];
    }

    if (fallback) return fallback;
    throw new AnalysisError(
      'INVALID_OUTPUT',
      `The model gave an invalid answer ${MAX_ATTEMPTS} times: ${problems.join('; ')}`,
    );
  }
}
