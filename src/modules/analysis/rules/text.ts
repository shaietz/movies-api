import { CONTRAST_WORDS } from './lexicon';

/**
 * Splits into sentences. Each one is an exact substring of the input, so it can be used as
 * a quote. Doesn't split after initials and titles ("Samuel L. Jackson", "Mr. Fox").
 */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<!\b(?:Mr|Mrs|Ms|Dr|St|vs|[A-Z])\.)(?<=[.!?…]["'”’)\]]*)\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

const TOKEN = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*|[,;:()—–]|(?<=\s)-(?=\s)/gu;
const WORD = /[\p{L}\p{N}]/u;
const contrastWords = new Set(CONTRAST_WORDS);

/** Lowercase words, with curly apostrophes normalised. */
export function toWords(text: string): string[] {
  return tokenize(text).filter((token) => WORD.test(token));
}

function tokenize(text: string): string[] {
  return findTokens(text).map(([token]) => token.toLowerCase());
}

/** Works on the original casing, so each match's index is a position in `text`. */
function findTokens(text: string): RegExpExecArray[] {
  return [...text.replace(/’/g, "'").matchAll(TOKEN)];
}

/**
 * Shortens a long sentence to at most `maxLength` characters around one of its words (an
 * index into toWords()). The result is still an exact substring of the sentence.
 */
export function excerpt(sentence: string, wordIndex: number, maxLength: number): string {
  if (sentence.length <= maxLength) return sentence;

  const words = findTokens(sentence).filter(([token]) => WORD.test(token));
  const position = words[wordIndex].index;
  const earliest = Math.max(0, position - Math.floor(maxLength / 2));
  // Start and end on whole words.
  const start = words.find((word) => word.index >= earliest)?.index ?? position;
  const hardEnd = start + maxLength;
  if (hardEnd >= sentence.length) return sentence.slice(start);
  const lastSpace = sentence.lastIndexOf(' ', hardEnd);
  return sentence.slice(start, lastSpace > position ? lastSpace : hardEnd).trim();
}

export interface Clause {
  words: string[];
  /** Whether a contrast word ("but", "however"...) separates it from the previous clause. */
  contrast: boolean;
}

/** Splits a sentence at punctuation, "and" and contrast words. */
export function splitClauses(sentence: string): Clause[] {
  const clauses: Clause[] = [];
  let current: Clause = { words: [], contrast: false };

  const startClause = (contrast: boolean) => {
    if (current.words.length > 0) {
      clauses.push(current);
      current = { words: [], contrast };
    } else {
      current.contrast ||= contrast; // ", but" is a single boundary
    }
  };

  for (const token of tokenize(sentence)) {
    if (contrastWords.has(token)) startClause(true);
    else if (token === 'and' || !WORD.test(token)) startClause(false);
    else current.words.push(token);
  }
  if (current.words.length > 0) clauses.push(current);
  return clauses;
}

export interface PhraseMatch<T> {
  value: T;
  phrase: string;
  /** Index of the first word, and of the last word (inclusive). */
  start: number;
  end: number;
}

/** Builds a whole-word matcher that prefers the longest phrase at each position. */
export function createMatcher<T>(entries: Iterable<readonly [phrase: string, value: T]>) {
  const values = new Map(entries);
  const maxLength = Math.max(0, ...[...values.keys()].map((p) => p.split(' ').length));

  return (words: string[]): PhraseMatch<T>[] => {
    const matches: PhraseMatch<T>[] = [];
    for (let start = 0; start < words.length; start += 1) {
      for (let length = Math.min(maxLength, words.length - start); length > 0; length -= 1) {
        const phrase = words.slice(start, start + length).join(' ');
        if (!values.has(phrase)) continue;
        const end = start + length - 1;
        matches.push({ value: values.get(phrase) as T, phrase, start, end });
        start = end;
        break;
      }
    }
    return matches;
  };
}
