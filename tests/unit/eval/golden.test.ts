import { GOLDEN_SET } from '../../../eval/dataset/golden';
import { ASPECTS } from '../../../src/modules/analysis/analysis.schema';
import { IMPROVED_EXAMPLES } from '../../../src/modules/analysis/llm/prompts/improved.examples';

const test = GOLDEN_SET.filter((r) => r.split === 'test');

describe('golden set', () => {
  it('has unique ids and texts', () => {
    expect(new Set(GOLDEN_SET.map((r) => r.id)).size).toBe(GOLDEN_SET.length);
    expect(new Set(GOLDEN_SET.map((r) => r.text)).size).toBe(GOLDEN_SET.length);
  });

  it('shares no review with the prompt examples', () => {
    const examples = new Set(IMPROVED_EXAMPLES.map((e) => e.review));
    expect(GOLDEN_SET.filter((r) => examples.has(r.text))).toEqual([]);
  });

  it.each(ASPECTS)('judges %s both positively and negatively in the test set', (aspect) => {
    const labels = test.map((r) => r.aspects[aspect]);
    expect(labels).toContain('positive');
    expect(labels).toContain('negative');
  });

  it('has spoilers and mismatches in the test set', () => {
    expect(test.filter((r) => r.isSpoiler).length).toBeGreaterThanOrEqual(5);
    expect(test.filter((r) => r.isMismatch).length).toBeGreaterThanOrEqual(3);
  });
});
