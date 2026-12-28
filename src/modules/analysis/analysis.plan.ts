import { createHash } from 'node:crypto';
import type { AnalysisStatus } from './analysis.types';

/**
 * Fingerprint of the analysed text. Stored with the analysis so that a result computed for an
 * older version of the text is never written over the analysis of a newer one.
 */
export function textHash(text: string): string {
  return createHash('sha256').update(text.trim()).digest('hex').slice(0, 16);
}

export type EditPlan = 'reanalyze' | 'recompute-mismatch' | 'none';

interface ReviewState {
  text: string;
  rating: number;
}

/**
 * What an edit means for the analysis:
 *   text changed                    -> analyse again (the old result is about other words)
 *   only the rating, analysis done  -> recompute the mismatch in code, no model call
 *   anything else                   -> nothing (a pending job reads the rating when it finishes)
 */
export function planAnalysisOnEdit(
  before: ReviewState & { status?: AnalysisStatus },
  after: ReviewState,
): EditPlan {
  if (textHash(before.text) !== textHash(after.text)) return 'reanalyze';
  if (before.rating !== after.rating && before.status === 'done') return 'recompute-mismatch';
  return 'none';
}
