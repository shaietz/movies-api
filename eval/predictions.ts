import type { AnalyzerOutput } from '../src/modules/analysis/analysis.schema';
import type { AnalyzerName } from '../src/modules/analysis/analysis.types';

/** What one version answered for one review, in one run. */
export interface Prediction {
  reviewId: string;
  /** 1-based: every review is analysed several times to measure stability. */
  run: number;
  latencyMs: number;
  /** Calls to the model: 0 for the rules, 2 when an answer had to be retried. */
  modelCalls: number;
  /** Did the first answer match the schema? null when the model wasn't called. */
  firstAnswerValid: boolean | null;
  /** Quotes in the first valid answer, before the analyzer drops the ones it can't find. */
  quotes: { total: number; found: number };
  output: AnalyzerOutput | null;
  /** Why there is no output. */
  error: string | null;
}

/** The saved results of one version (eval/results/<analyzer>.json). */
export interface EvalResults {
  analyzer: AnalyzerName;
  model: string | null;
  finishedAt: string;
  predictions: Prediction[];
}
