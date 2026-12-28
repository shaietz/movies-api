import {
  createMatcher,
  excerpt,
  splitClauses,
  splitSentences,
  toWords,
} from '../../../src/modules/analysis/rules/text';

describe('rules text helpers', () => {
  it('splits sentences on punctuation and new lines', () => {
    expect(splitSentences('Great film! Loved it...\nWould watch again')).toEqual([
      'Great film!',
      'Loved it...',
      'Would watch again',
    ]);
  });

  it('does not split after initials and titles', () => {
    expect(splitSentences('Samuel L. Jackson and Mr. Fox shine. Go.')).toEqual([
      'Samuel L. Jackson and Mr. Fox shine.',
      'Go.',
    ]);
  });

  it('returns no sentences for blank text', () => {
    expect(splitSentences(' \n ')).toEqual([]);
  });

  it('splits clauses and marks the contrasting ones', () => {
    expect(splitClauses('Good cast, but slow and long')).toEqual([
      { words: ['good', 'cast'], contrast: false },
      { words: ['slow'], contrast: true },
      { words: ['long'], contrast: false },
    ]);
  });

  it('normalises case and curly apostrophes', () => {
    expect(toWords('It ISN’T well-acted!')).toEqual(['it', "isn't", 'well-acted']);
  });

  it('shortens a sentence around a word without cutting words', () => {
    const sentence = 'One two three four five six seven eight nine ten';
    expect(excerpt(sentence, 5, 20)).toBe('four five six seven');
    expect(excerpt(sentence, 0, 100)).toBe(sentence);
  });

  it('matches whole words only and prefers the longest phrase', () => {
    const match = createMatcher([
      ['better', 1],
      ['could be better', 2],
    ]);
    expect(match(['this', 'could', 'be', 'better']).map((m) => m.value)).toEqual([2]);
    expect(match(['betterment'])).toEqual([]);
  });
});
