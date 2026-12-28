import { env } from '../../src/config/env';
import {
  analyzerOutputSchema,
  ASPECTS,
  type AnalyzerOutput,
} from '../../src/modules/analysis/analysis.schema';
import type { AnalyzerName } from '../../src/modules/analysis/analysis.types';
import { createAnalyzer } from '../../src/modules/analysis/analyzer.factory';
import { createLlmClient } from '../../src/modules/analysis/llm/createLlmClient';
import type { LlmClient, LlmRequest } from '../../src/modules/analysis/llm/llmClient';
import { findQuote } from '../../src/modules/analysis/llm/quotes';
import { goldenReview } from '../dataset/golden';
import type { Prediction } from '../predictions';

/** Passes calls on to the real client and keeps the raw answers, which the analyzer hides. */
class RecordingClient implements LlmClient {
  readonly model: string;
  calls = 0;
  answers: string[] = [];

  constructor(private readonly inner: LlmClient) {
    this.model = inner.model;
  }

  async complete(request: LlmRequest): Promise<string> {
    this.calls += 1;
    const answer = await this.inner.complete(request);
    this.answers.push(answer);
    return answer;
  }
}

function parseAnswer(raw: string): AnalyzerOutput | null {
  try {
    return analyzerOutputSchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

function countQuotes(text: string, output: AnalyzerOutput | null) {
  const quotes = ASPECTS.flatMap((a) => output?.aspects[a].quote ?? []);
  return { total: quotes.length, found: quotes.filter((q) => findQuote(text, q) !== null).length };
}

/** Runs one version on one review. Everything measured goes into the result. */
export async function predict(
  name: AnalyzerName,
  reviewId: string,
  llm: LlmClient = createLlmClient(env),
): Promise<Omit<Prediction, 'run'>> {
  const { text, rating } = goldenReview(reviewId);
  const client = new RecordingClient(llm);
  const analyzer = createAnalyzer(name, client);

  let output: AnalyzerOutput | null = null;
  let error: string | null = null;
  const startedAt = performance.now();
  try {
    output = await analyzer.analyze({ text, rating });
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const latencyMs = performance.now() - startedAt;

  const parsed = client.answers.map(parseAnswer);
  return {
    reviewId,
    latencyMs: Math.round(latencyMs * 100) / 100,
    modelCalls: client.calls,
    firstAnswerValid: client.calls === 0 ? null : Boolean(parsed[0]),
    quotes: countQuotes(text, client.calls === 0 ? output : (parsed.find(Boolean) ?? null)),
    output,
    error,
  };
}

/** Promptfoo custom provider: one instance per analyzer version. */
export default class AnalyzerProvider {
  private readonly name: AnalyzerName;

  constructor(options: { config: { analyzer: AnalyzerName } }) {
    this.name = options.config.analyzer;
  }

  id(): string {
    return this.name;
  }

  async callApi(_prompt: string, context: { vars: { id: string } }) {
    return { output: await predict(this.name, context.vars.id) };
  }
}
