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

  it('returns the LLM analyzer with the basic prompt for ANALYZER=llm-basic', () => {
    const analyzer = createAnalyzer('llm-basic', client);
    expect(analyzer).toBeInstanceOf(LlmReviewAnalyzer);
    expect(analyzer.name).toBe('llm-basic');
    expect(analyzer.model).toBe('fake-model');
  });

  it('uses the configured model when no client is given', () => {
    expect(createAnalyzer('llm-basic').model).toBe(env.OLLAMA_MODEL);
  });

  it('fails clearly for llm-improved, not built yet', () => {
    expect(() => createAnalyzer('llm-improved', client)).toThrow('not implemented yet');
  });
});
