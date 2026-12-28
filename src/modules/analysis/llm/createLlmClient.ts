import type { Env } from '../../../config/env';
import type { LlmClient } from './llmClient';
import { OllamaClient } from './ollamaClient';

type LlmSettings = Pick<Env, 'OLLAMA_URL' | 'OLLAMA_MODEL' | 'LLM_TIMEOUT_MS'>;

/** The one place that decides which model the LLM analyzers talk to. */
export function createLlmClient(settings: LlmSettings, fetchImpl?: typeof fetch): LlmClient {
  return new OllamaClient({
    baseUrl: settings.OLLAMA_URL,
    model: settings.OLLAMA_MODEL,
    timeoutMs: settings.LLM_TIMEOUT_MS,
    fetch: fetchImpl,
  });
}
