import { z } from 'zod';
import { ASPECTS, OVERALL_SENTIMENTS } from '../../src/modules/analysis/analysis.schema';
import { RATING_MAX, RATING_MIN } from '../../src/shared/constants/movies';
import rawReviews from './reviews.json';

const goldenReviewSchema = z.strictObject({
  id: z.string(),
  /** dev: may be looked at while changing a prompt. test: only for the final numbers. */
  split: z.enum(['dev', 'test']),
  /** The kind of case, to see where a version fails. */
  category: z.string(),
  rating: z.number().int().min(RATING_MIN).max(RATING_MAX),
  text: z.string(),
  /** Only the aspects the review judges. A missing aspect is expected to be not_mentioned. */
  aspects: z.partialRecord(z.enum(ASPECTS), z.enum(['positive', 'negative', 'mixed'])),
  isSpoiler: z.boolean(),
  overallSentiment: z.enum(OVERALL_SENTIMENTS),
  isMismatch: z.boolean(),
});

export type GoldenReview = z.infer<typeof goldenReviewSchema>;

export const GOLDEN_SET: GoldenReview[] = z.array(goldenReviewSchema).parse(rawReviews);

export function goldenReview(id: string): GoldenReview {
  const review = GOLDEN_SET.find((r) => r.id === id);
  if (!review) throw new Error(`No review "${id}" in the golden set`);
  return review;
}
