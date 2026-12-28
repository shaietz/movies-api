import { ASPECTS, type Aspect } from '../src/modules/analysis/analysis.schema';
import { computeRatingMismatch } from '../src/modules/analysis/ratingMismatch';
import type { GoldenReview } from './dataset/golden';
import type { Prediction } from './predictions';

export interface Scored {
  golden: GoldenReview;
  prediction: Prediction;
}

/** The fields of one review that are graded, as comparable strings. */
export type Fields = Record<Aspect | 'spoiler' | 'mismatch' | 'overall', string>;
export const FIELD_NAMES = [...ASPECTS, 'spoiler', 'mismatch', 'overall'] as const;

export function expectedFields(golden: GoldenReview): Fields {
  return {
    acting: golden.aspects.acting ?? 'not_mentioned',
    plot: golden.aspects.plot ?? 'not_mentioned',
    directing: golden.aspects.directing ?? 'not_mentioned',
    cinematography: golden.aspects.cinematography ?? 'not_mentioned',
    music: golden.aspects.music ?? 'not_mentioned',
    spoiler: golden.isSpoiler ? 'yes' : 'no',
    mismatch: golden.isMismatch ? 'yes' : 'no',
    overall: golden.overallSentiment,
  };
}

/** A failed analysis has no answer: every field counts as wrong. */
export function predictedFields({ golden, prediction }: Scored): Fields {
  const { output } = prediction;
  if (!output) return Object.fromEntries(FIELD_NAMES.map((f) => [f, 'failed'])) as Fields;
  return {
    acting: output.aspects.acting.sentiment,
    plot: output.aspects.plot.sentiment,
    directing: output.aspects.directing.sentiment,
    cinematography: output.aspects.cinematography.sentiment,
    music: output.aspects.music.sentiment,
    spoiler: output.spoiler.isSpoiler ? 'yes' : 'no',
    mismatch: computeRatingMismatch(output.overallSentiment, golden.rating).isMismatch
      ? 'yes'
      : 'no',
    overall: output.overallSentiment,
  };
}

/** The fields a version got wrong for one review. */
export function wrongFields(scored: Scored): (keyof Fields)[] {
  const expected = expectedFields(scored.golden);
  const actual = predictedFields(scored);
  return FIELD_NAMES.filter((field) => expected[field] !== actual[field]);
}

/**
 * The bar, set before any LLM version was scored on the test set:
 *   an answer passes when at most 1 of its 8 graded fields is wrong,
 *   a review passes when at least 90% of its runs pass (with 3 runs: all of them),
 *   a version is ready for production when at least 90% of the test reviews pass.
 */
export const MAX_WRONG_FIELDS = 1;
export const PASS_THRESHOLD = 0.9;

export const answerPasses = (scored: Scored): boolean =>
  wrongFields(scored).length <= MAX_WRONG_FIELDS;

const ratio = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

interface Pair {
  expected: string;
  actual: string;
}

export function accuracy(pairs: Pair[]): number | null {
  return ratio(pairs.filter((p) => p.expected === p.actual).length, pairs.length);
}

/**
 * F1 over everything except the "nothing here" answer. Accuracy alone flatters a version that
 * always says not_mentioned / no. A wrong sentiment is both a false alarm and a miss.
 */
export function f1(pairs: Pair[], nothing: string): number | null {
  const isClaim = (value: string) => value !== nothing && value !== 'failed';
  const expected = pairs.filter((p) => p.expected !== nothing).length;
  const claimed = pairs.filter((p) => isClaim(p.actual)).length;
  const correct = pairs.filter((p) => isClaim(p.actual) && p.actual === p.expected).length;
  return ratio(2 * correct, expected + claimed);
}

/** Nearest-rank percentile. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

/** Share of reviews that got the same graded answer in every run. null with a single run. */
export function stability(scored: Scored[]): number | null {
  const answers = new Map<string, string[]>();
  for (const s of scored) {
    const key = s.golden.id;
    answers.set(key, [...(answers.get(key) ?? []), JSON.stringify(predictedFields(s))]);
  }
  const repeated = [...answers.values()].filter((a) => a.length > 1);
  return ratio(repeated.filter((a) => new Set(a).size === 1).length, repeated.length);
}

/** Share of reviews that pass in at least PASS_THRESHOLD of their runs. */
export function passRate(scored: Scored[]): number | null {
  const runs = new Map<string, boolean[]>();
  for (const s of scored) {
    runs.set(s.golden.id, [...(runs.get(s.golden.id) ?? []), answerPasses(s)]);
  }
  const reviews = [...runs.values()];
  const passed = reviews.filter((r) => r.filter(Boolean).length / r.length >= PASS_THRESHOLD);
  return ratio(passed.length, reviews.length);
}

export interface Metrics {
  reviews: number;
  runs: number;
  passRate: number | null;
  aspects: Record<Aspect, { accuracy: number | null; f1: number | null }>;
  aspectAccuracy: number | null;
  aspectF1: number | null;
  spoilerF1: number | null;
  mismatchF1: number | null;
  overallAccuracy: number | null;
  quotesFound: number | null;
  firstAnswerValid: number | null;
  failed: number | null;
  stability: number | null;
  latencyP50: number | null;
  latencyP95: number | null;
}

export function computeMetrics(scored: Scored[]): Metrics {
  const rows = scored.map((s) => ({
    expected: expectedFields(s.golden),
    actual: predictedFields(s),
  }));
  const pairs = (field: keyof Fields): Pair[] =>
    rows.map((r) => ({ expected: r.expected[field], actual: r.actual[field] }));

  const allAspects = ASPECTS.flatMap((aspect) => pairs(aspect));
  const predictions = scored.map((s) => s.prediction);
  const answered = predictions.filter((p) => p.firstAnswerValid !== null);
  const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
  // A review without text never reaches the model, so its latency says nothing.
  const latencies = scored
    .filter((s) => s.golden.text.trim() !== '')
    .map((s) => s.prediction.latencyMs);

  return {
    reviews: new Set(scored.map((s) => s.golden.id)).size,
    runs: Math.max(0, ...predictions.map((p) => p.run)),
    passRate: passRate(scored),
    aspects: Object.fromEntries(
      ASPECTS.map((a) => [a, { accuracy: accuracy(pairs(a)), f1: f1(pairs(a), 'not_mentioned') }]),
    ) as Metrics['aspects'],
    aspectAccuracy: accuracy(allAspects),
    aspectF1: f1(allAspects, 'not_mentioned'),
    spoilerF1: f1(pairs('spoiler'), 'no'),
    mismatchF1: f1(pairs('mismatch'), 'no'),
    overallAccuracy: accuracy(pairs('overall')),
    quotesFound: ratio(
      sum(predictions.map((p) => p.quotes.found)),
      sum(predictions.map((p) => p.quotes.total)),
    ),
    firstAnswerValid: ratio(answered.filter((p) => p.firstAnswerValid).length, answered.length),
    failed: ratio(predictions.filter((p) => !p.output).length, predictions.length),
    stability: stability(scored),
    latencyP50: percentile(latencies, 50),
    latencyP95: percentile(latencies, 95),
  };
}
