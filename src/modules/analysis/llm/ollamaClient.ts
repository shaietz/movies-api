import { AnalysisError } from '../analysis.types';
import type { LlmClient, LlmRequest } from './llmClient';

/**
 * Room for the prompt and the answer together. Ollama's own default depends on the machine, and
 * it silently cuts a prompt that doesn't fit. The largest case is the few-shot prompt plus a
 * 5000-character review in a language that needs many tokens, such as Hebrew.
 */
const CONTEXT_TOKENS = 8192;
/** A full analysis needs a few hundred tokens. This stops an answer that never ends. */
const MAX_ANSWER_TOKENS = 1024;

export interface OllamaClientOptions {
  baseUrl: string;
  model: string;
  timeoutMs: number;
  /** Injected in tests; the global fetch otherwise. */
  fetch?: typeof fetch;
}

interface OllamaChatResponse {
  message?: { content?: string };
  error?: string;
}

/** Talks to a local Ollama server through its /api/chat endpoint. */
export class OllamaClient implements LlmClient {
  readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaClientOptions) {
    this.model = options.model;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetch ?? fetch;
  }

  async complete({ messages, schema }: LlmRequest): Promise<string> {
    const response = await this.post({
      model: this.model,
      messages,
      format: schema,
      stream: false,
      // Same input, same answer, as far as the model allows: needed for a fair comparison.
      options: { temperature: 0, num_ctx: CONTEXT_TOKENS, num_predict: MAX_ANSWER_TOKENS },
    });

    const body = await this.readJson(response);

    if (!response.ok) {
      if (response.status === 404) {
        throw new AnalysisError(
          'MODEL_UNAVAILABLE',
          `Ollama has no model "${this.model}". Download it with: ollama pull ${this.model}`,
        );
      }
      throw new AnalysisError(
        'MODEL_UNAVAILABLE',
        `Ollama answered ${response.status}: ${body.error ?? 'no details'}`,
      );
    }

    const content = body.message?.content;
    if (typeof content !== 'string' || content.trim() === '') {
      throw new AnalysisError('INVALID_OUTPUT', 'Ollama returned an empty answer');
    }
    return content;
  }

  private async post(payload: unknown): Promise<Response> {
    try {
      return await this.fetchImpl(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      // AbortSignal.timeout() rejects with a DOMException, which is not always `instanceof Error`.
      if ((err as { name?: unknown } | null)?.name === 'TimeoutError') {
        throw new AnalysisError(
          'TIMEOUT',
          `The model did not answer within ${this.timeoutMs} ms`,
          err,
        );
      }
      throw new AnalysisError('MODEL_UNAVAILABLE', `Can't reach Ollama at ${this.baseUrl}`, err);
    }
  }

  private async readJson(response: Response): Promise<OllamaChatResponse> {
    try {
      return (await response.json()) as OllamaChatResponse;
    } catch (err) {
      throw new AnalysisError(
        'INVALID_OUTPUT',
        `Ollama sent a response that is not JSON (HTTP ${response.status})`,
        err,
      );
    }
  }
}
