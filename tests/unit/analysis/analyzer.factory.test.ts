import { createAnalyzer } from '../../../src/modules/analysis/analyzer.factory';
import { RulesAnalyzer } from '../../../src/modules/analysis/rules/rules.analyzer';

describe('createAnalyzer', () => {
  it('returns the rules analyzer for ANALYZER=rules', () => {
    const analyzer = createAnalyzer('rules');
    expect(analyzer).toBeInstanceOf(RulesAnalyzer);
    expect(analyzer.name).toBe('rules');
  });

  it.each(['llm-basic', 'llm-improved'] as const)('fails clearly for %s, not built yet', (name) => {
    expect(() => createAnalyzer(name)).toThrow(`ANALYZER=${name} is not implemented yet`);
  });
});
