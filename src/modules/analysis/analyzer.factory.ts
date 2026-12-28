import { env } from '../../config/env';
import type { AnalyzerName, ReviewAnalyzer } from './analysis.types';
import { createLlmClient } from './llm/createLlmClient';
import type { LlmClient } from './llm/llmClient';
import { LlmReviewAnalyzer } from './llm/llmReview.analyzer';
import { basicPrompt } from './llm/prompts/basic.prompt';
import { improvedPrompt } from './llm/prompts/improved.prompt';
import { RulesAnalyzer } from './rules/rules.analyzer';

/**
 * Turns the ANALYZER setting into the matching implementation.
 * The LLM versions talk to the configured model, unless given another client (tests, eval).
 */
export function createAnalyzer(name: AnalyzerName, llmClient?: LlmClient): ReviewAnalyzer {
  switch (name) {
    case 'rules':
      return new RulesAnalyzer();
    case 'llm-basic':
      return new LlmReviewAnalyzer(llmClient ?? createLlmClient(env), basicPrompt);
    case 'llm-improved':
      return new LlmReviewAnalyzer(llmClient ?? createLlmClient(env), improvedPrompt);
  }
}
