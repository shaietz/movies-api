import { emptyAspectSummary, summarizeAspects } from '../../../src/modules/analysis/aspectSummary';
import { analyzerOutput } from '../../helpers/fakeAnalyzer';

const zero = { positive: 0, negative: 0, mixed: 0 };

describe('summarizeAspects', () => {
  it('is all zeros with no analysed reviews', () => {
    expect(summarizeAspects([])).toEqual(emptyAspectSummary());
    expect(emptyAspectSummary()).toEqual({
      analyzedCount: 0,
      spoilerCount: 0,
      aspects: { acting: zero, plot: zero, directing: zero, cinematography: zero, music: zero },
    });
  });

  it('counts positive, negative and mixed per aspect', () => {
    const praised = analyzerOutput();
    const panned = analyzerOutput({
      aspects: {
        ...analyzerOutput().aspects,
        acting: { sentiment: 'negative', quote: 'Wooden acting.' },
        music: { sentiment: 'mixed', quote: 'The score is loud but catchy.' },
      },
    });

    const summary = summarizeAspects([praised, praised, panned]);

    expect(summary.analyzedCount).toBe(3);
    expect(summary.aspects.acting).toEqual({ positive: 2, negative: 1, mixed: 0 });
    expect(summary.aspects.music).toEqual({ positive: 0, negative: 0, mixed: 1 });
    expect(summary.aspects.plot).toEqual(zero);
  });

  it('does not count an aspect that is not mentioned', () => {
    const summary = summarizeAspects([analyzerOutput()]);
    const total = Object.values(summary.aspects.directing).reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });

  it('counts the reviews that contain spoilers', () => {
    const spoiler = analyzerOutput({ spoiler: { isSpoiler: true, reason: 'Reveals the ending.' } });
    expect(summarizeAspects([spoiler, analyzerOutput(), spoiler]).spoilerCount).toBe(2);
  });
});
