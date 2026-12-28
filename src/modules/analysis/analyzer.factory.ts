import type { AnalyzerName, ReviewAnalyzer } from './analysis.types';
import { RulesAnalyzer } from './rules/rules.analyzer';

/** Turns the ANALYZER setting into the matching implementation. */
export function createAnalyzer(name: AnalyzerName): ReviewAnalyzer {
  switch (name) {
    case 'rules':
      return new RulesAnalyzer();
    case 'llm-basic':
    case 'llm-improved':
      throw new Error(`ANALYZER=${name} is not implemented yet`);
  }
}
