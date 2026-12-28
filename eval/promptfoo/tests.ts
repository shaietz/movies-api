import { GOLDEN_SET } from '../dataset/golden';

/** The golden set as Promptfoo test cases. EVAL_SPLIT and EVAL_LIMIT run only part of it. */
export default function tests() {
  const { EVAL_SPLIT, EVAL_LIMIT } = process.env;
  return GOLDEN_SET.filter((r) => !EVAL_SPLIT || r.split === EVAL_SPLIT)
    .slice(0, EVAL_LIMIT ? Number(EVAL_LIMIT) : undefined)
    .map(({ id, split, category, rating, text }) => ({
      description: `${id} ${category}`,
      vars: { id, rating, text },
      metadata: { split, category },
    }));
}
