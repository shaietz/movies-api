/**
 * Analyses again the reviews whose analysis failed (e.g. Ollama was not running),
 * with the analyzer configured in ANALYZER. Waits until all of them are done.
 *
 *   npm run analyze:retry          failed analyses only
 *   npm run analyze:retry -- --all also reviews that were never analysed (e.g. older data)
 */
import { connectDB, disconnectDB } from '../src/config/db';
import { env } from '../src/config/env';
import { reviewAnalysisService } from '../src/modules/analysis/reviewAnalysis.service';
import { ReviewModel } from '../src/modules/reviews/review.model';

async function analyzeRetry() {
  const includeMissing = process.argv.includes('--all');
  await connectDB(env.MONGO_URI);

  const queued = await reviewAnalysisService.retryFailed({ includeMissing });
  console.log(`Analysing ${queued} review(s) with ANALYZER=${env.ANALYZER}...`);
  await reviewAnalysisService.drain();

  const byStatus = await ReviewModel.aggregate<{ _id: string | null; count: number }>([
    { $group: { _id: '$analysis.status', count: { $sum: 1 } } },
  ]);
  for (const { _id, count } of byStatus) console.log(`  ${_id ?? 'not analysed'}: ${count}`);

  await disconnectDB();
}

analyzeRetry().catch((err) => {
  console.error('Retrying analyses failed', err);
  process.exit(1);
});
