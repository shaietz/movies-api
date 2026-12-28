import { escapeRegex } from '../../../shared/utils/regex';

/** Quotation marks and ellipses that models like to add around a quote. */
const WRAPPING = /^(?:["'“”‘’\s]|\.{3}|…)+|(?:["'“”‘’\s]|\.{3}|…)+$/g;

/**
 * Finds a model's quote in the review and returns the review's own wording, or null if it
 * isn't there. Case, whitespace and the style of quotation marks may differ; words may not.
 */
export function findQuote(text: string, quote: string): string | null {
  const wanted = quote.replace(WRAPPING, '');
  if (wanted === '') return null;

  const pattern = escapeRegex(wanted)
    .replace(/\s+/g, '\\s+')
    .replace(/['‘’]/g, "['‘’]")
    .replace(/["“”]/g, '["“”]');
  return new RegExp(pattern, 'i').exec(text)?.[0] ?? null;
}
