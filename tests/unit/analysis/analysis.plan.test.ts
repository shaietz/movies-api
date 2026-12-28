import { planAnalysisOnEdit, textHash } from '../../../src/modules/analysis/analysis.plan';

describe('textHash', () => {
  it('is the same for the same text', () => {
    expect(textHash('Great acting.')).toBe(textHash('Great acting.'));
  });

  it('differs when the text differs', () => {
    expect(textHash('Great acting.')).not.toBe(textHash('Great acting!'));
  });

  it('ignores surrounding whitespace, like the stored text does', () => {
    expect(textHash('  Great acting.\n')).toBe(textHash('Great acting.'));
  });

  it('is a short hex string', () => {
    expect(textHash('anything')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('planAnalysisOnEdit', () => {
  const before = { text: 'Great acting.', rating: 8 };

  it('analyses again when the text changes', () => {
    for (const status of ['done', 'pending', 'failed', undefined] as const) {
      expect(planAnalysisOnEdit({ ...before, status }, { ...before, text: 'Weak plot.' })).toBe(
        'reanalyze',
      );
    }
  });

  it('only recomputes the mismatch when just the rating changes on a finished analysis', () => {
    expect(planAnalysisOnEdit({ ...before, status: 'done' }, { ...before, rating: 2 })).toBe(
      'recompute-mismatch',
    );
  });

  it.each(['pending', 'failed', undefined] as const)(
    'does nothing when just the rating changes and the analysis is %s',
    (status) => {
      // pending: the running job reads the rating when it finishes.
      // failed / never analysed: there is no result to correct.
      expect(planAnalysisOnEdit({ ...before, status }, { ...before, rating: 2 })).toBe('none');
    },
  );

  it('does nothing when neither text nor rating changes', () => {
    expect(planAnalysisOnEdit({ ...before, status: 'done' }, { ...before })).toBe('none');
  });

  it('treats a whitespace-only change to the text as no change', () => {
    expect(
      planAnalysisOnEdit({ ...before, status: 'done' }, { ...before, text: ' Great acting. ' }),
    ).toBe('none');
  });
});
