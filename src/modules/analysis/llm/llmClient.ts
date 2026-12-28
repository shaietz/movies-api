export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmRequest {
  messages: LlmMessage[];
  /** JSON Schema the answer must follow (structured output). */
  schema: Record<string, unknown>;
}

/**
 * The only thing the LLM analyzers know about the model, so it can be swapped:
 * Ollama in the app and the eval, a fake in tests.
 * complete() resolves with the model's raw answer (JSON text, not yet validated)
 * or rejects with an AnalysisError (MODEL_UNAVAILABLE, TIMEOUT or INVALID_OUTPUT).
 */
export interface LlmClient {
  readonly model: string;
  complete(request: LlmRequest): Promise<string>;
}
