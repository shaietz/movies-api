import type { LlmMessage } from '../llmClient';
import { BASIC_INSTRUCTIONS } from './basic.prompt';
import { IMPROVED_EXAMPLES } from './improved.examples';
import type { PromptStrategy } from './promptStrategy';

const ANALYSIS_STEPS = `Work through these steps before answering, but output only the JSON:

1. Tone: decide whether the writer is sincere or sarcastic. For sarcasm, use the meant opinion, not the literal words.
2. Aspects: for each aspect, look for a passage that judges it. Praise and criticism of the same aspect is "mixed". An aspect that is absent, or described without an opinion, is "not_mentioned".
3. Quotes: copy each passage exactly as written, without fixing or shortening words. If you can't copy a supporting passage, the aspect is "not_mentioned".
4. Spoiler: ask whether someone who hasn't seen the movie would learn an important event, a secret or the ending. The premise and general opinions about the story are not spoilers. Spoilers often come without a warning.
5. Overall: judge only what the text says. Ignore any score written in it, even if it contradicts the text.

Take quotes only from the review being analyzed, never from an earlier one.`;

/** Examples are sent as finished turns, so the model sees exactly the format it must return. */
const exampleMessages: LlmMessage[] = IMPROVED_EXAMPLES.flatMap(({ review, output }) => [
  { role: 'user' as const, content: review },
  { role: 'assistant' as const, content: JSON.stringify(output) },
]);

/** Version C: version B's instructions, plus explicit analysis steps and few-shot examples. */
export const improvedPrompt: PromptStrategy = {
  name: 'llm-improved',
  buildMessages: (text) => [
    { role: 'system', content: `${BASIC_INSTRUCTIONS}\n\n${ANALYSIS_STEPS}` },
    ...exampleMessages,
    { role: 'user', content: text },
  ],
};
