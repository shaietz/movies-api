import { goldenReview } from '../dataset/golden';
import {
  answerPasses,
  expectedFields,
  FIELD_NAMES,
  predictedFields,
  wrongFields,
} from '../metrics';
import type { Prediction } from '../predictions';

/** Promptfoo assertion: compares an answer with the labels, field by field. */
export default function assertFields(
  output: Prediction | string,
  context: { vars: { id: string } },
) {
  const prediction = typeof output === 'string' ? (JSON.parse(output) as Prediction) : output;
  const scored = { golden: goldenReview(context.vars.id), prediction };
  const wrong = wrongFields(scored);
  const expected = expectedFields(scored.golden);
  const actual = predictedFields(scored);

  return {
    pass: answerPasses(scored),
    score: 1 - wrong.length / FIELD_NAMES.length,
    reason:
      prediction.error ??
      (wrong.map((f) => `${f}: expected ${expected[f]}, got ${actual[f]}`).join('; ') ||
        'All fields are correct'),
    namedScores: Object.fromEntries(FIELD_NAMES.map((f) => [f, wrong.includes(f) ? 0 : 1])),
  };
}
