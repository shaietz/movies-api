import { env } from '../../config/env';
import { recalculateMovieStats } from '../reviews/movieStats';
import { ReviewModel } from '../reviews/review.model';
import { textHash } from './analysis.plan';
import type { AnalyzerOutput } from './analysis.schema';
import { AnalysisError, type AnalysisErrorCode, type ReviewAnalyzer } from './analysis.types';
import { AnalysisQueue } from './analysisQueue';
import { createAnalyzer } from './analyzer.factory';
import { computeRatingMismatch } from './ratingMismatch';

export type FailureCode = AnalysisErrorCode | 'INTERNAL';

let override: ReviewAnalyzer | undefined;
let configured: ReviewAnalyzer | undefined;

/** The analyzer chosen by ANALYZER, created on first use. Tests can swap it with useAnalyzer(). */
function currentAnalyzer(): ReviewAnalyzer {
  if (override) return override;
  configured ??= createAnalyzer(env.ANALYZER);
  return configured;
}

function analyzerName() {
  return override?.name ?? env.ANALYZER;
}

function toFailure(err: unknown): { code: FailureCode; message: string } {
  if (err instanceof AnalysisError) return { code: err.code, message: err.message };
  return { code: 'INTERNAL', message: err instanceof Error ? err.message : String(err) };
}

/** How many times to retry the final write when the rating changes under us. */
const WRITE_ATTEMPTS = 3;

const queue = new AnalysisQueue((reviewId) => reviewAnalysisService.run(reviewId));

/**
 * Runs review analyses in the background and stores the outcome on the review.
 * The review itself is always saved first, so the model can never block or break a save.
 */
export const reviewAnalysisService = {
  /** For tests: run every analysis with this analyzer (undefined goes back to ANALYZER). */
  useAnalyzer(analyzer: ReviewAnalyzer | undefined): void {
    override = analyzer;
  },

  /** The analysis to store when a review is saved with this text; the job fills it in later. */
  pendingFor(text: string) {
    return { status: 'pending' as const, analyzer: analyzerName(), textHash: textHash(text) };
  },

  schedule(reviewId: string): void {
    queue.enqueue(reviewId);
  },

  /** Resolves when the background queue is empty (used by tests and scripts). */
  drain(): Promise<void> {
    return queue.drain();
  },

  /** Analyses one review whose analysis is pending. */
  async run(reviewId: string): Promise<void> {
    const review = await ReviewModel.findById(reviewId, {
      movie: 1,
      text: 1,
      rating: 1,
      analysis: 1,
    }).lean();
    if (review?.analysis?.status !== 'pending') return;
    const hash = review.analysis.textHash;
    const movieId = String(review.movie);

    let analyzer: ReviewAnalyzer;
    let output: AnalyzerOutput;
    try {
      analyzer = currentAnalyzer();
      output = await analyzer.analyze({ text: review.text, rating: review.rating });
    } catch (err) {
      // Only if the text is still the one we were asked about.
      await ReviewModel.updateOne(
        { _id: reviewId, 'analysis.textHash': hash },
        {
          $set: { 'analysis.status': 'failed', 'analysis.failure': toFailure(err) },
          $unset: { 'analysis.result': 1, 'analysis.analyzedAt': 1 },
        },
      );
      await recalculateMovieStats(movieId);
      return;
    }

    // The rating can change while the model works: compute the mismatch from the rating as it
    // is now, and only write if neither the text nor the rating changed in between.
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const current = await ReviewModel.findOne(
        { _id: reviewId, 'analysis.textHash': hash },
        { rating: 1 },
      ).lean();
      if (!current) return; // the text changed: this result is about old words

      const written = await ReviewModel.updateOne(
        { _id: reviewId, 'analysis.textHash': hash, rating: current.rating },
        {
          $set: {
            analysis: {
              status: 'done',
              analyzer: analyzer.name,
              model: analyzer.model,
              textHash: hash,
              result: {
                ...output,
                mismatch: computeRatingMismatch(output.overallSentiment, current.rating),
              },
              analyzedAt: new Date(),
            },
          },
        },
      );
      if (written.matchedCount === 1) {
        await recalculateMovieStats(movieId);
        return;
      }
    }
  },

  /** After a rating-only edit: correct the mismatch of a finished analysis, no model call. */
  async recomputeMismatch(reviewId: string): Promise<void> {
    const review = await ReviewModel.findById(reviewId, { rating: 1, analysis: 1 }).lean();
    const result = review?.analysis?.status === 'done' ? review.analysis.result : undefined;
    if (!review || !result) return;

    await ReviewModel.updateOne(
      { _id: reviewId, 'analysis.status': 'done', rating: review.rating },
      {
        $set: {
          'analysis.result.mismatch': computeRatingMismatch(result.overallSentiment, review.rating),
        },
      },
    );
  },

  /** Queues analyses left pending, e.g. by a restart in the middle of a job. */
  async resumePending(): Promise<number> {
    const pending = await ReviewModel.find({ 'analysis.status': 'pending' }, { _id: 1 }).lean();
    for (const { _id } of pending) this.schedule(String(_id));
    return pending.length;
  },

  /**
   * Analyses failed reviews again, with the analyzer configured now.
   * includeMissing also covers reviews that were never analysed (e.g. written before this feature).
   */
  async retryFailed({ includeMissing = false } = {}): Promise<number> {
    const failed = { 'analysis.status': 'failed' as const };
    const reviews = await (
      includeMissing
        ? ReviewModel.find({ $or: [failed, { analysis: { $exists: false } }] }, { text: 1 })
        : ReviewModel.find(failed, { text: 1 })
    ).lean();

    for (const review of reviews) {
      await ReviewModel.updateOne(
        { _id: review._id },
        { $set: { analysis: this.pendingFor(review.text) } },
      );
      this.schedule(String(review._id));
    }
    return reviews.length;
  },
};
