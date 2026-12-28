import {
  ASPECTS,
  type AnalyzerOutput,
  type Aspect,
  type AspectResult,
  type OverallSentiment,
} from '../analysis.schema';
import type { AnalyzeInput, ReviewAnalyzer } from '../analysis.types';
import {
  ASPECT_KEYWORDS,
  NEGATIONS,
  NEGATIVE_WORDS,
  NEUTRAL_PHRASES,
  NEW_SUBJECT_WORDS,
  POSITIVE_WORDS,
  SPOILER_PHRASES,
} from './lexicon';
import {
  createMatcher,
  excerpt,
  splitClauses,
  splitSentences,
  toWords,
  type PhraseMatch,
} from './text';

type Polarity = 'positive' | 'negative';

interface Opinion {
  polarity: Polarity;
  position: number;
}

interface AspectOpinion {
  aspect: Aspect;
  polarity: Polarity;
}

/** How many words before an opinion word a negation still applies ("not a very good"). */
const NEGATION_WINDOW = 3;
/** A clause this short that names an aspect is part of a list ("the acting, music and..."). */
const LIST_ITEM_MAX_WORDS = 3;
/** Share of opinion words that must agree before the whole text counts as one-sided. */
const ONE_SIDED_SHARE = 0.75;
/** Upper limit of analyzerOutputSchema; a review can be one 5000-character sentence. */
const MAX_QUOTE_LENGTH = 500;

const matchAspects = createMatcher(
  ASPECTS.flatMap((aspect) => ASPECT_KEYWORDS[aspect].map((word) => [word, aspect] as const)),
);
const matchOpinions = createMatcher<Polarity | 'neutral'>([
  ...POSITIVE_WORDS.map((word) => [word, 'positive'] as const),
  ...NEGATIVE_WORDS.map((word) => [word, 'negative'] as const),
  ...NEUTRAL_PHRASES.map((phrase) => [phrase, 'neutral'] as const),
]);
const matchSpoilers = createMatcher(SPOILER_PHRASES.map((phrase) => [phrase, true] as const));

const negations = new Set(NEGATIONS);
const newSubjectWords = new Set(NEW_SUBJECT_WORDS);

const isNegation = (word: string) => negations.has(word) || word.endsWith("n't");
const flip = (polarity: Polarity): Polarity => (polarity === 'positive' ? 'negative' : 'positive');

function findOpinions(words: string[]): Opinion[] {
  const matches = matchOpinions(words);
  // "not only" and "nothing short of" must not negate what follows them.
  const isNeutral = (i: number) =>
    matches.some((m) => m.value === 'neutral' && i >= m.start && i <= m.end);

  return matches.flatMap(({ value, start }) => {
    if (value === 'neutral') return [];
    const windowStart = Math.max(0, start - NEGATION_WINDOW);
    const negated = words
      .slice(windowStart, start)
      .some((word, i) => isNegation(word) && !isNeutral(windowStart + i));
    return [{ polarity: negated ? flip(value) : value, position: start }];
  });
}

/** The aspect whose keyword is closest to the opinion word. */
function nearestAspect(aspects: PhraseMatch<Aspect>[], position: number): Aspect {
  const distance = (m: PhraseMatch<Aspect>) =>
    position < m.start ? m.start - position : Math.max(0, position - m.end);
  return aspects.reduce((best, m) => (distance(m) < distance(best) ? m : best)).value;
}

/** Works out which aspect each opinion in the sentence is about. */
function analyzeSentence(sentence: string) {
  const aspectOpinions: AspectOpinion[] = [];
  const polarities: Polarity[] = [];
  /** What a clause without its own subject refers to: "the plot is clever, but slow". */
  let subject: Aspect[] = [];
  /** List items still waiting for their opinion: "the acting, music and plot are great". */
  let pending: Aspect[] = [];
  let previous: Polarity[] = [];

  const assign = (aspects: Aspect[], values: Polarity[]) => {
    for (const aspect of aspects) {
      for (const polarity of values) aspectOpinions.push({ aspect, polarity });
    }
  };

  for (const { words, contrast } of splitClauses(sentence)) {
    const aspects = matchAspects(words);
    const opinions = findOpinions(words);
    const values = opinions.map((o) => o.polarity);
    polarities.push(...values);
    if (contrast) pending = [];

    if (aspects.length > 0) {
      const named = aspects.map((m) => m.value);
      if (opinions.length > 0) {
        for (const { polarity, position } of opinions) {
          assign([nearestAspect(aspects, position)], [polarity]);
        }
        assign(pending, values);
        subject = [...pending, ...named];
        pending = [];
        previous = values;
      } else if (words.length <= LIST_ITEM_MAX_WORDS) {
        pending.push(...named);
        subject = [...pending];
      } else {
        // Describes the aspect without judging it: "the plot follows a detective".
        pending = [];
        subject = named;
        previous = [];
      }
    } else if (newSubjectWords.has(words[0])) {
      subject = [];
      pending = [];
      previous = [];
    } else if (opinions.length > 0) {
      assign([...new Set(subject)], values);
      pending = [];
      previous = values;
    }
  }

  // Trailing list items share the opinion before them: "great acting, music and plot".
  assign(pending, previous);
  return { aspectOpinions, polarities };
}

/** The sentence, shortened around the aspect's keyword when it is too long to store. */
function quoteFor(aspect: Aspect, sentence: string): string {
  const keyword = matchAspects(toWords(sentence)).find((m) => m.value === aspect);
  return excerpt(sentence, keyword?.start ?? 0, MAX_QUOTE_LENGTH);
}

function summarizeAspect(
  aspect: Aspect,
  sentences: { sentence: string; aspectOpinions: AspectOpinion[] }[],
): AspectResult {
  const mentions = sentences
    .map(({ sentence, aspectOpinions }) => ({
      sentence,
      polarities: new Set(aspectOpinions.filter((o) => o.aspect === aspect).map((o) => o.polarity)),
    }))
    .filter(({ polarities }) => polarities.size > 0);

  if (mentions.length === 0) return { sentiment: 'not_mentioned', quote: null };

  const all = new Set(mentions.flatMap(({ polarities }) => [...polarities]));
  if (all.size === 1) {
    return { sentiment: [...all][0], quote: quoteFor(aspect, mentions[0].sentence) };
  }

  // Prefer a sentence that shows both sides on its own.
  const best = mentions.find(({ polarities }) => polarities.size > 1) ?? mentions[0];
  return { sentiment: 'mixed', quote: quoteFor(aspect, best.sentence) };
}

function summarizeOverall(polarities: Polarity[]): OverallSentiment {
  if (polarities.length === 0) return 'neutral';
  const positiveShare = polarities.filter((p) => p === 'positive').length / polarities.length;
  if (positiveShare >= ONE_SIDED_SHARE) return 'positive';
  if (positiveShare <= 1 - ONE_SIDED_SHARE) return 'negative';
  return 'mixed';
}

function detectSpoiler(sentences: string[]): AnalyzerOutput['spoiler'] {
  for (const sentence of sentences) {
    const [match] = matchSpoilers(toWords(sentence));
    if (match) {
      return { isSpoiler: true, reason: `The review contains the phrase "${match.phrase}".` };
    }
  }
  return { isSpoiler: false, reason: 'No spoiler phrases were found.' };
}

/** Version A: keyword rules only, no model. The baseline the LLM versions are compared to. */
export class RulesAnalyzer implements ReviewAnalyzer {
  readonly name = 'rules';

  async analyze({ text }: AnalyzeInput): Promise<AnalyzerOutput> {
    const sentences = splitSentences(text);
    const analyzed = sentences.map((sentence) => ({ sentence, ...analyzeSentence(sentence) }));

    return {
      aspects: {
        acting: summarizeAspect('acting', analyzed),
        plot: summarizeAspect('plot', analyzed),
        directing: summarizeAspect('directing', analyzed),
        cinematography: summarizeAspect('cinematography', analyzed),
        music: summarizeAspect('music', analyzed),
      },
      spoiler: detectSpoiler(sentences),
      overallSentiment: summarizeOverall(analyzed.flatMap((s) => s.polarities)),
    };
  }
}
