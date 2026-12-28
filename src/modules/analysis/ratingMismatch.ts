import { RATING_MAX } from '../../shared/constants/movies';
import type { OverallSentiment } from './analysis.schema';

/** At or below this, a rating can't go with clearly positive text. */
export const LOW_RATING_MAX = 4;
/** At or above this, a rating can't go with clearly negative text. */
export const HIGH_RATING_MIN = 7;

export interface RatingMismatch {
  isMismatch: boolean;
  reason: string;
}

/**
 * Decided in code, not by the model: the model only says how positive the text is, and
 * comparing that with a number is a rule, so it stays cheap, deterministic and testable.
 * Mixed or neutral text fits any rating.
 */
export function computeRatingMismatch(sentiment: OverallSentiment, rating: number): RatingMismatch {
  const scale = `${rating}/${RATING_MAX}`;

  if (sentiment === 'positive' && rating <= LOW_RATING_MAX) {
    return { isMismatch: true, reason: `Rated ${scale}, but the text is positive.` };
  }
  if (sentiment === 'negative' && rating >= HIGH_RATING_MIN) {
    return { isMismatch: true, reason: `Rated ${scale}, but the text is negative.` };
  }
  return { isMismatch: false, reason: `A rating of ${scale} fits ${sentiment} text.` };
}
