import type { AnalyzerName } from '../../analysis.types';
import type { LlmMessage } from '../llmClient';

/** The only thing that differs between the LLM versions: how the model is asked. */
export interface PromptStrategy {
  readonly name: AnalyzerName;
  /**
   * Gets the text only. The rating is left out on purpose: it would bias overallSentiment,
   * which is later compared with the rating to detect a mismatch.
   */
  buildMessages(text: string): LlmMessage[];
}
