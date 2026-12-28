import { env } from '../../../src/config/env';
import { createAnalyzer } from '../../../src/modules/analysis/analyzer.factory';
import { LlmReviewAnalyzer } from '../../../src/modules/analysis/llm/llmReview.analyzer';
import { RulesAnalyzer } from '../../../src/modules/analysis/rules/rules.analyzer';
import { FakeLlmClient } from '../../helpers/fakeLlmClient';

const client = FakeLlmClient.answering({});

describe('createAnalyzer', () => {
  it('returns the rules analyzer for ANALYZER=rules', () => {
    const analyzer = createAnalyzer('rules');
    expect(analyzer).toBeInstanceOf(RulesAnalyzer);
    expect(analyzer.name).toBe('rules');
  });

  it.each(['llm-basic', 'llm-improved'] as const)('returns the LLM analyzer for %s', (name) => {
    const analyzer = createAnalyzer(name, client);
    expect(analyzer).toBeInstanceOf(LlmReviewAnalyzer);
    expect(analyzer.name).toBe(name);
    expect(analyzer.model).toBe('fake-model');
  });

  it.each(['llm-basic', 'llm-improved'] as const)('%s uses the configured model', (name) => {
    expect(createAnalyzer(name).model).toBe(env.OLLAMA_MODEL);
  });
});
