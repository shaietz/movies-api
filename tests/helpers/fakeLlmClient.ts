import { AnalysisError, type AnalysisErrorCode } from '../../src/modules/analysis/analysis.types';
import type { LlmClient, LlmRequest } from '../../src/modules/analysis/llm/llmClient';

/**
 * One scripted answer:
 *   string                 - returned as is (use it for broken JSON)
 *   object                 - returned as JSON text
 *   Error / AnalysisError  - thrown
 *   { delayMs, then }      - waits, then plays `then`
 */
export type FakeStep = string | Error | { delayMs: number; then: FakeStep } | object;

/**
 * A stand-in for the model in tests: no Ollama, same answer every run.
 * Each call plays the next step; the last step repeats.
 */
export class FakeLlmClient implements LlmClient {
  readonly model = 'fake-model';
  readonly calls: LlmRequest[] = [];
  private index = 0;

  constructor(private readonly steps: FakeStep[]) {
    if (steps.length === 0) throw new Error('FakeLlmClient needs at least one step');
  }

  static answering(answer: object | string): FakeLlmClient {
    return new FakeLlmClient([answer]);
  }

  static failing(code: AnalysisErrorCode, message = `fake ${code}`): FakeLlmClient {
    return new FakeLlmClient([new AnalysisError(code, message)]);
  }

  async complete(request: LlmRequest): Promise<string> {
    this.calls.push(request);
    const step = this.steps[Math.min(this.index, this.steps.length - 1)];
    this.index += 1;
    return play(step);
  }
}

async function play(step: FakeStep): Promise<string> {
  if (typeof step === 'string') return step;
  if (step instanceof Error) throw step;
  if ('delayMs' in step && 'then' in step) {
    await new Promise((resolve) => setTimeout(resolve, step.delayMs));
    return play(step.then);
  }
  return JSON.stringify(step);
}
