import { Schema } from 'mongoose';
import {
  ASPECT_SENTIMENTS,
  ASPECTS,
  OVERALL_SENTIMENTS,
  type Aspect,
} from '../analysis/analysis.schema';
import { ANALYSIS_STATUSES, ANALYZER_NAMES } from '../analysis/analysis.types';

const aspectSchema = new Schema(
  {
    sentiment: { type: String, enum: ASPECT_SENTIMENTS, required: true },
    quote: { type: String, default: null },
  },
  { _id: false },
);

const aspectsDefinition = Object.fromEntries(
  ASPECTS.map((aspect) => [aspect, { type: aspectSchema, required: true }]),
) as Record<Aspect, { type: typeof aspectSchema; required: true }>;

const resultSchema = new Schema(
  {
    aspects: new Schema(aspectsDefinition, { _id: false }),
    spoiler: {
      isSpoiler: { type: Boolean, required: true },
      reason: { type: String, required: true },
    },
    overallSentiment: { type: String, enum: OVERALL_SENTIMENTS, required: true },
    // Computed in code from overallSentiment and the review's rating.
    mismatch: {
      isMismatch: { type: Boolean, required: true },
      reason: { type: String, required: true },
    },
  },
  { _id: false },
);

/** The analysis of one review, embedded in the review document. */
export const reviewAnalysisSchema = new Schema(
  {
    status: { type: String, enum: ANALYSIS_STATUSES, required: true },
    analyzer: { type: String, enum: ANALYZER_NAMES, required: true },
    model: { type: String },
    // Hash of the text that was analysed, so a stale result never overwrites a newer one.
    textHash: { type: String, required: true },
    result: { type: resultSchema, default: undefined },
    failure: {
      type: new Schema({ code: String, message: String }, { _id: false }),
      default: undefined,
    },
    analyzedAt: { type: Date },
  },
  { _id: false },
);
