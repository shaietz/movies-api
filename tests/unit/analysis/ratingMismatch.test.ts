import { computeRatingMismatch } from '../../../src/modules/analysis/ratingMismatch';

describe('computeRatingMismatch', () => {
  it.each([
    [1, 'positive'],
    [4, 'positive'],
    [7, 'negative'],
    [10, 'negative'],
  ] as const)('flags rating %i with %s text', (rating, sentiment) => {
    const result = computeRatingMismatch(sentiment, rating);
    expect(result.isMismatch).toBe(true);
    expect(result.reason).toContain(`${rating}/10`);
    expect(result.reason).toContain(sentiment);
  });

  it.each([
    [5, 'positive'],
    [10, 'positive'],
    [1, 'negative'],
    [6, 'negative'],
  ] as const)('accepts rating %i with %s text', (rating, sentiment) => {
    expect(computeRatingMismatch(sentiment, rating).isMismatch).toBe(false);
  });

  it.each([1, 5, 10])('never flags mixed or neutral text (rating %i)', (rating) => {
    expect(computeRatingMismatch('mixed', rating).isMismatch).toBe(false);
    expect(computeRatingMismatch('neutral', rating).isMismatch).toBe(false);
  });

  it('always gives a reason', () => {
    expect(computeRatingMismatch('positive', 8).reason).not.toBe('');
  });
});
