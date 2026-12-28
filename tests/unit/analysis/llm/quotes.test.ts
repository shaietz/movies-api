import { findQuote } from '../../../../src/modules/analysis/llm/quotes';

const TEXT = 'The cast is SUPERB.\n  It’s a “slow” film (sadly).';

describe('findQuote', () => {
  it.each([
    ['an exact quote', 'The cast is SUPERB.', 'The cast is SUPERB.'],
    ['different case', 'the cast is superb', 'The cast is SUPERB'],
    ['straight instead of curly marks', 'It\'s a "slow" film', 'It’s a “slow” film'],
    ['different whitespace', 'SUPERB. It’s a', 'SUPERB.\n  It’s a'],
    ['added quotation marks and ellipses', '"...cast is superb..."', 'cast is SUPERB'],
    ['regex characters', 'film (sadly).', 'film (sadly).'],
  ])('finds %s and returns the wording of the review', (_label, quote, expected) => {
    expect(findQuote(TEXT, quote)).toBe(expected);
  });

  it.each([
    ['a paraphrase', 'The cast is excellent.'],
    ['skipped words', 'The cast is a film'],
    ['only punctuation', '"..."'],
    ['an empty quote', ''],
  ])('returns null for %s', (_label, quote) => {
    expect(findQuote(TEXT, quote)).toBeNull();
  });
});
