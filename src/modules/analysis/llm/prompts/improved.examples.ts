import type { AnalyzerOutput } from '../../analysis.schema';

export interface PromptExample {
  /** The hard case it teaches. */
  covers: string;
  review: string;
  output: AnalyzerOutput;
}

const notMentioned = { sentiment: 'not_mentioned', quote: null } as const;

/**
 * Worked examples for version C, all about invented movies.
 * Never copy a review from the eval golden set here (or the other way round): the model
 * would be graded on answers it was shown.
 */
export const IMPROVED_EXAMPLES: PromptExample[] = [
  {
    covers: 'mixed opinions, about one aspect and across aspects',
    review:
      'The first hour of the story is gripping, then it falls apart completely. Mira Holt is magnetic in the lead, though, and every frame looks like a painting.',
    output: {
      aspects: {
        acting: { sentiment: 'positive', quote: 'Mira Holt is magnetic in the lead' },
        plot: {
          sentiment: 'mixed',
          quote: 'The first hour of the story is gripping, then it falls apart completely.',
        },
        directing: notMentioned,
        cinematography: { sentiment: 'positive', quote: 'every frame looks like a painting' },
        music: notMentioned,
      },
      spoiler: {
        isSpoiler: false,
        reason: 'It judges the story without revealing what happens in it.',
      },
      overallSentiment: 'mixed',
    },
  },
  {
    covers: 'sarcasm',
    review:
      'Oh, brilliant, another two hours of people whispering in corridors. The composer apparently owns one drum and is very proud of it. What a triumph.',
    output: {
      aspects: {
        acting: notMentioned,
        plot: {
          sentiment: 'negative',
          quote: 'another two hours of people whispering in corridors',
        },
        directing: notMentioned,
        cinematography: notMentioned,
        music: {
          sentiment: 'negative',
          quote: 'The composer apparently owns one drum and is very proud of it.',
        },
      },
      spoiler: { isSpoiler: false, reason: 'No specific event in the story is revealed.' },
      overallSentiment: 'negative',
    },
  },
  {
    covers: 'a hidden spoiler, with no warning or typical spoiler words',
    review:
      'Beautifully directed. I only wish the lighthouse keeper had burned the letters before his daughter learned he sank the ferry himself.',
    output: {
      aspects: {
        acting: notMentioned,
        plot: notMentioned,
        directing: { sentiment: 'positive', quote: 'Beautifully directed.' },
        cinematography: notMentioned,
        music: notMentioned,
      },
      spoiler: {
        isSpoiler: true,
        reason: 'It reveals that the lighthouse keeper sank the ferry himself.',
      },
      overallSentiment: 'positive',
    },
  },
  {
    covers: 'a rating that contradicts the text',
    review:
      'The cast sleepwalks through it, the director has no idea where to point our attention, and I checked my watch six times. 10/10.',
    output: {
      aspects: {
        acting: { sentiment: 'negative', quote: 'The cast sleepwalks through it' },
        plot: notMentioned,
        directing: {
          sentiment: 'negative',
          quote: 'the director has no idea where to point our attention',
        },
        cinematography: notMentioned,
        music: notMentioned,
      },
      spoiler: { isSpoiler: false, reason: 'It contains only opinions and no plot details.' },
      overallSentiment: 'negative',
    },
  },
];
