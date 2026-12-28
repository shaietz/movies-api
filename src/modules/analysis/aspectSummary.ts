import { ASPECTS, type AnalyzerOutput, type Aspect } from './analysis.schema';

export interface AspectCounts {
  positive: number;
  negative: number;
  mixed: number;
}

/** What the movie details show about its reviews, e.g. "Acting: 14 positive, 3 negative". */
export interface AspectSummary {
  /** Reviews with a finished analysis; the rest (pending, failed, never analysed) aren't counted. */
  analyzedCount: number;
  spoilerCount: number;
  aspects: Record<Aspect, AspectCounts>;
}

export function emptyAspectSummary(): AspectSummary {
  return {
    analyzedCount: 0,
    spoilerCount: 0,
    aspects: Object.fromEntries(
      ASPECTS.map((aspect) => [aspect, { positive: 0, negative: 0, mixed: 0 }]),
    ) as Record<Aspect, AspectCounts>,
  };
}

/** Adds up the finished analyses of a movie's reviews. "Not mentioned" is not counted. */
export function summarizeAspects(
  results: Pick<AnalyzerOutput, 'aspects' | 'spoiler'>[],
): AspectSummary {
  const summary = emptyAspectSummary();
  for (const result of results) {
    summary.analyzedCount += 1;
    if (result.spoiler.isSpoiler) summary.spoilerCount += 1;
    for (const aspect of ASPECTS) {
      const sentiment = result.aspects[aspect].sentiment;
      if (sentiment !== 'not_mentioned') summary.aspects[aspect][sentiment] += 1;
    }
  }
  return summary;
}
