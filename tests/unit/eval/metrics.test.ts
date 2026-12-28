import type { GoldenReview } from '../../../eval/dataset/golden';
import {
  accuracy,
  computeMetrics,
  f1,
  passRate,
  percentile,
  stability,
  wrongFields,
  type Scored,
} from '../../../eval/metrics';
import type { AnalyzerOutput } from '../../../src/modules/analysis/analysis.schema';

const golden: GoldenReview = {
  id: 'x1',
  split: 'test',
  category: 'simple',
  rating: 9,
  text: 'The cast is superb.',
  aspects: { acting: 'positive' },
  isSpoiler: false,
  overallSentiment: 'positive',
  isMismatch: false,
};
const none = { sentiment: 'not_mentioned', quote: null } as const;
const correct: AnalyzerOutput = {
  aspects: {
    acting: { sentiment: 'positive', quote: 'The cast is superb.' },
    plot: none,
    directing: none,
    cinematography: none,
    music: none,
  },
  spoiler: { isSpoiler: false, reason: 'None.' },
  overallSentiment: 'positive',
};

function scored(output: AnalyzerOutput | null, run = 1, latencyMs = 10): Scored {
  return {
    golden,
    prediction: {
      reviewId: golden.id,
      run,
      latencyMs,
      modelCalls: 1,
      firstAnswerValid: output !== null,
      quotes: { total: 2, found: 1 },
      output,
      error: output ? null : 'failed',
    },
  };
}

const pair = (expected: string, actual: string) => ({ expected, actual });

describe('eval metrics', () => {
  it('computes accuracy, and null when there is nothing to measure', () => {
    expect(accuracy([pair('a', 'a'), pair('a', 'b')])).toBe(0.5);
    expect(accuracy([])).toBeNull();
  });

  it('computes F1 from hits, false alarms and misses', () => {
    // 1 hit, 1 false alarm, 1 miss
    expect(
      f1([pair('yes', 'yes'), pair('no', 'yes'), pair('yes', 'no'), pair('no', 'no')], 'no'),
    ).toBe(0.5);
  });

  it('gives no F1 credit for never claiming anything', () => {
    expect(f1([pair('yes', 'no'), pair('no', 'no'), pair('no', 'no')], 'no')).toBe(0);
  });

  it('counts a wrong sentiment as both a false alarm and a miss', () => {
    expect(f1([pair('positive', 'negative'), pair('positive', 'positive')], 'not_mentioned')).toBe(
      0.5,
    );
  });

  it('counts a failed analysis as a miss but not as a false alarm', () => {
    expect(f1([pair('yes', 'failed'), pair('yes', 'yes'), pair('no', 'failed')], 'no')).toBeCloseTo(
      2 / 3,
    );
  });

  it('uses the nearest-rank percentile', () => {
    expect(percentile([40, 10, 30, 20], 50)).toBe(20);
    expect(percentile([40, 10, 30, 20], 95)).toBe(40);
    expect(percentile([], 50)).toBeNull();
  });

  it('lists the wrong fields, deriving the mismatch from the overall sentiment', () => {
    expect(wrongFields(scored(correct))).toEqual([]);
    expect(wrongFields(scored({ ...correct, overallSentiment: 'negative' }))).toEqual([
      'mismatch',
      'overall',
    ]);
    expect(wrongFields(scored(null))).toHaveLength(8);
  });

  it('measures stability across runs only', () => {
    expect(stability([scored(correct)])).toBeNull();
    expect(stability([scored(correct, 1), scored(correct, 2)])).toBe(1);
    expect(stability([scored(correct, 1), scored(null, 2)])).toBe(0);
  });

  it('passes a review only when at least 90% of its runs have at most one wrong field', () => {
    const oneWrong = { ...correct, spoiler: { isSpoiler: true, reason: 'x' } };
    const twoWrong: AnalyzerOutput = { ...correct, overallSentiment: 'negative' };
    expect(passRate([scored(correct, 1), scored(oneWrong, 2)])).toBe(1);
    expect(passRate([scored(correct, 1), scored(correct, 2), scored(twoWrong, 3)])).toBe(0);
    expect(passRate([])).toBeNull();
  });

  it('combines everything', () => {
    expect(computeMetrics([scored(correct, 1, 10), scored(null, 2, 30)])).toMatchObject({
      reviews: 1,
      runs: 2,
      aspectAccuracy: 0.5,
      quotesFound: 0.5,
      firstAnswerValid: 0.5,
      failed: 0.5,
      latencyP50: 10,
      latencyP95: 30,
    });
  });
});
