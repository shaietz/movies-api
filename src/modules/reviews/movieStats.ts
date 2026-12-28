import { summarizeAspects } from '../analysis/aspectSummary';
import { MovieModel } from '../movies/movie.model';
import { ReviewModel } from './review.model';

export interface RatingStats {
  ratingAverage: number;
  reviewCount: number;
}

/** Pure helper for the rating stats. Rounded to one decimal; 0 when there are no reviews. */
export function calculateRatingStats(ratings: number[]): RatingStats {
  const reviewCount = ratings.length;
  if (reviewCount === 0) return { ratingAverage: 0, reviewCount: 0 };

  const sum = ratings.reduce((total, rating) => total + rating, 0);
  const ratingAverage = Math.round((sum / reviewCount) * 10) / 10;
  return { ratingAverage, reviewCount };
}

/**
 * Recomputes everything a movie shows about its reviews from scratch and stores it on the movie:
 * ratingAverage and reviewCount from all reviews, aspectSummary from the finished analyses.
 * Recomputing (instead of adjusting by one review) means the numbers can never drift.
 *
 * Kept apart from the reviews service so the analysis job can call it too, without the two
 * services importing each other.
 */
export async function recalculateMovieStats(movieId: string): Promise<void> {
  const reviews = await ReviewModel.find(
    { movie: movieId },
    { rating: 1, analysis: 1, _id: 0 },
  ).lean();

  const stats = calculateRatingStats(reviews.map((r) => r.rating));
  const finished = reviews.flatMap((r) =>
    r.analysis?.status === 'done' && r.analysis.result ? [r.analysis.result] : [],
  );
  const aspectSummary = summarizeAspects(finished as Parameters<typeof summarizeAspects>[0]);

  await MovieModel.updateOne({ _id: movieId }, { $set: { ...stats, aspectSummary } });
}
