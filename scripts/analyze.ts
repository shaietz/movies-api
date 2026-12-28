/**
 * Runs one review through the configured analyzer and prints the result. No database needed.
 *
 *   npm run analyze -- "Great acting but a weak plot." 9
 *   ANALYZER=llm-basic npm run analyze -- "Great acting but a weak plot." 9
 */
import { env } from '../src/config/env';
import { ASPECTS } from '../src/modules/analysis/analysis.schema';
import { createAnalyzer } from '../src/modules/analysis/analyzer.factory';
import { computeRatingMismatch } from '../src/modules/analysis/ratingMismatch';
import { RATING_MAX, RATING_MIN } from '../src/shared/constants/movies';

async function main() {
  const [text, ratingArg] = process.argv.slice(2);
  const rating = Number(ratingArg);
  if (!text || !Number.isInteger(rating) || rating < RATING_MIN || rating > RATING_MAX) {
    throw new Error(
      `Usage: npm run analyze -- "<review text>" <rating ${RATING_MIN}-${RATING_MAX}>`,
    );
  }

  const analyzer = createAnalyzer(env.ANALYZER);
  console.log(`Analyzer: ${analyzer.name}${analyzer.model ? ` (${analyzer.model})` : ''}\n`);

  const startedAt = performance.now();
  const result = await analyzer.analyze({ text, rating });
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(2);

  for (const aspect of ASPECTS) {
    const { sentiment, quote } = result.aspects[aspect];
    console.log(`${aspect.padEnd(15)} ${sentiment.padEnd(14)} ${quote ? `"${quote}"` : ''}`.trim());
  }
  const mismatch = computeRatingMismatch(result.overallSentiment, rating);
  console.log(`\noverall         ${result.overallSentiment}`);
  console.log(
    `spoiler         ${result.spoiler.isSpoiler ? 'yes' : 'no'} - ${result.spoiler.reason}`,
  );
  console.log(`mismatch        ${mismatch.isMismatch ? 'yes' : 'no'} - ${mismatch.reason}`);
  console.log(`\nTook ${seconds}s`);
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
