import { z } from 'zod';

/** The five aspects the assignment asks about, in display order. */
export const ASPECTS = ['acting', 'plot', 'directing', 'cinematography', 'music'] as const;
export type Aspect = (typeof ASPECTS)[number];

export const ASPECT_SENTIMENTS = ['positive', 'negative', 'mixed', 'not_mentioned'] as const;
export type AspectSentiment = (typeof ASPECT_SENTIMENTS)[number];

/** The review as a whole. Used in code to decide whether the rating contradicts the text. */
export const OVERALL_SENTIMENTS = ['positive', 'negative', 'mixed', 'neutral'] as const;
export type OverallSentiment = (typeof OVERALL_SENTIMENTS)[number];

const MAX_QUOTE_LENGTH = 500;
const MAX_REASON_LENGTH = 300;

/**
 * One aspect: what the writer thought, plus a quote from the review that supports it.
 * A mentioned aspect must have a quote; an aspect that is not mentioned must not.
 */
export const aspectResultSchema = z
  .object({
    sentiment: z.enum(ASPECT_SENTIMENTS),
    quote: z.string().trim().max(MAX_QUOTE_LENGTH).nullable(),
  })
  .refine((a) => (a.sentiment === 'not_mentioned') === (a.quote === null || a.quote === ''), {
    message: 'A mentioned aspect needs a quote, and one that is not mentioned has none',
    path: ['quote'],
  })
  .transform((a) => ({ ...a, quote: a.quote === '' ? null : a.quote }));

/**
 * What every analyzer (rules or LLM) returns for one review.
 * The rating mismatch is not here: it is computed in code from overallSentiment and the rating.
 */
export const analyzerOutputSchema = z.object({
  aspects: z.strictObject({
    acting: aspectResultSchema,
    plot: aspectResultSchema,
    directing: aspectResultSchema,
    cinematography: aspectResultSchema,
    music: aspectResultSchema,
  }),
  spoiler: z.object({
    isSpoiler: z.boolean(),
    reason: z.string().trim().min(1).max(MAX_REASON_LENGTH),
  }),
  overallSentiment: z.enum(OVERALL_SENTIMENTS),
});

export type AspectResult = z.output<typeof aspectResultSchema>;
export type AnalyzerOutput = z.output<typeof analyzerOutputSchema>;

/**
 * JSON Schema of the analyzer output, sent to the model as its structured-output format.
 * The refinements (quote vs not_mentioned) can't be expressed there; Zod checks them on the answer.
 */
export function analyzerOutputJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(analyzerOutputSchema, { io: 'input', unrepresentable: 'any' });
}
