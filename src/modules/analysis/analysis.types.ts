import type { AnalyzerOutput } from './analysis.schema';

/**
 * The three versions being compared. Which one runs is a configuration change only (ANALYZER).
 *   rules        - A: keywords and rules in code, no LLM (the baseline)
 *   llm-basic    - B: one LLM call, schema only, no examples
 *   llm-improved - C: the same call with few-shot examples or explicit analysis steps
 */
export const ANALYZER_NAMES = ['rules', 'llm-basic', 'llm-improved'] as const;
export type AnalyzerName = (typeof ANALYZER_NAMES)[number];

/**
 * The analysis stored on a review: pending until the background job runs,
 * then done (with a result) or failed (with the reason). A review that was never analysed has none.
 */
export const ANALYSIS_STATUSES = ['pending', 'done', 'failed'] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];

export interface AnalyzeInput {
  text: string;
  rating: number;
}

/**
 * Every version implements this, so the rest of the system never knows which one runs.
 * analyze() resolves with an answer that already passed analyzerOutputSchema,
 * or rejects with an AnalysisError.
 */
export interface ReviewAnalyzer {
  readonly name: AnalyzerName;
  /** The model behind it, for the LLM versions (stored with each analysis). */
  readonly model?: string;
  analyze(input: AnalyzeInput): Promise<AnalyzerOutput>;
}

export type AnalysisErrorCode = 'MODEL_UNAVAILABLE' | 'TIMEOUT' | 'INVALID_OUTPUT';

/** Why an analysis failed. Stored on the review, so the review itself is still saved. */
export class AnalysisError extends Error {
  constructor(
    public readonly code: AnalysisErrorCode,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AnalysisError';
  }
}
