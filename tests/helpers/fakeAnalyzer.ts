import type { AnalyzerOutput } from '../../src/modules/analysis/analysis.schema';
import type {
  AnalyzeInput,
  AnalyzerName,
  ReviewAnalyzer,
} from '../../src/modules/analysis/analysis.types';

const notMentioned = { sentiment: 'not_mentioned' as const, quote: null };

/** A valid analyzer answer; override what the test cares about. */
export function analyzerOutput(overrides: Partial<AnalyzerOutput> = {}): AnalyzerOutput {
  return {
    aspects: {
      acting: { sentiment: 'positive', quote: 'Great acting.' },
      plot: notMentioned,
      directing: notMentioned,
      cinematography: notMentioned,
      music: notMentioned,
    },
    spoiler: { isSpoiler: false, reason: 'No plot details are revealed.' },
    overallSentiment: 'positive',
    ...overrides,
  };
}

type Behaviour = AnalyzerOutput | Error | ((input: AnalyzeInput) => Promise<AnalyzerOutput>);

/** A stand-in analyzer: answers, fails, or runs a function the test controls. */
export class FakeAnalyzer implements ReviewAnalyzer {
  readonly calls: AnalyzeInput[] = [];

  constructor(
    private behaviour: Behaviour = analyzerOutput(),
    readonly name: AnalyzerName = 'llm-basic',
    readonly model: string | undefined = 'fake-model',
  ) {}

  async analyze(input: AnalyzeInput): Promise<AnalyzerOutput> {
    this.calls.push(input);
    if (typeof this.behaviour === 'function') return this.behaviour(input);
    if (this.behaviour instanceof Error) throw this.behaviour;
    return this.behaviour;
  }
}
