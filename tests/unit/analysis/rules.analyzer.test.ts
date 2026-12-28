import { RulesAnalyzer } from '../../../src/modules/analysis/rules/rules.analyzer';
import { ASPECTS, analyzerOutputSchema } from '../../../src/modules/analysis/analysis.schema';
import { computeRatingMismatch } from '../../../src/modules/analysis/ratingMismatch';

const analyzer = new RulesAnalyzer();

/** Every answer in this file must also satisfy the schema shared by all versions. */
async function analyze(text: string, rating = 5) {
  const output = await analyzer.analyze({ text, rating });
  expect(analyzerOutputSchema.parse(output)).toEqual(output);
  return output;
}

/** Only the aspects that were mentioned, e.g. `{ acting: 'positive' }`. */
async function sentiments(text: string) {
  const { aspects } = await analyze(text);
  return Object.fromEntries(
    ASPECTS.filter((a) => aspects[a].sentiment !== 'not_mentioned').map((a) => [
      a,
      aspects[a].sentiment,
    ]),
  );
}

describe('RulesAnalyzer', () => {
  describe('aspects', () => {
    it.each([
      ['The performances were superb.', { acting: 'positive' }],
      ['The actors were wooden.', { acting: 'negative' }],
      ['A gripping story.', { plot: 'positive' }],
      ['The script is a mess.', { plot: 'negative' }],
      ['Masterful direction.', { directing: 'positive' }],
      ['The pacing was terrible.', { directing: 'negative' }],
      ['Breathtaking cinematography.', { cinematography: 'positive' }],
      ['The camera work is sloppy.', { cinematography: 'negative' }],
      ['The soundtrack is unforgettable.', { music: 'positive' }],
      ['The score was annoying.', { music: 'negative' }],
      ['Well-acted throughout.', { acting: 'positive' }],
    ])('%s', async (text, expected) => {
      expect(await sentiments(text)).toEqual(expected);
    });

    it('ignores an aspect that is described but not judged', async () => {
      expect(await sentiments('The plot follows a detective and the acting is great.')).toEqual({
        acting: 'positive',
      });
    });

    it('does not match keywords inside other words', async () => {
      expect(await sentiments('A great broadcast of an exacting castle.')).toEqual({});
    });
  });

  describe('several opinions', () => {
    it.each([
      ['Great acting but a weak plot.', { acting: 'positive', plot: 'negative' }],
      ['The acting was great, the plot was boring.', { acting: 'positive', plot: 'negative' }],
      ['The acting was great and the music was awful.', { acting: 'positive', music: 'negative' }],
      ['The plot is clever but slow.', { plot: 'mixed' }],
      ['The acting is superb. Sadly the acting gets bad later.', { acting: 'mixed' }],
      [
        'The acting, music and plot were great.',
        { acting: 'positive', music: 'positive', plot: 'positive' },
      ],
      [
        'Great acting, music and plot.',
        { acting: 'positive', music: 'positive', plot: 'positive' },
      ],
      ['The music was beautiful but the film was boring.', { music: 'positive' }],
      ['The music was beautiful but I was bored.', { music: 'positive' }],
    ])('%s', async (text, expected) => {
      expect(await sentiments(text)).toEqual(expected);
    });
  });

  describe('negation', () => {
    it.each([
      ['The acting was not good.', 'negative'],
      ['The acting isn’t very good.', 'negative'],
      ['The acting was never boring.', 'positive'],
      ['The acting was not bad.', 'positive'],
      ['The acting was not only good but moving.', 'positive'],
      ['The acting was nothing short of brilliant.', 'positive'],
      ["The acting couldn't be better.", 'positive'],
      ['The acting could have been better.', 'negative'],
      ["I didn't like the acting at all.", 'negative'],
      ['The acting was a letdown.', 'negative'],
    ])('%s -> %s', async (text, expected) => {
      expect(await sentiments(text)).toEqual({ acting: expected });
    });
  });

  describe('quotes', () => {
    it('quotes the sentence that carries the opinion, word for word', async () => {
      const text = 'I saw it twice.  The acting — wow — is SUPERB! The plot’s fine.';
      const { aspects } = await analyze(text);

      expect(aspects.acting.quote).toBe('The acting — wow — is SUPERB!');
      expect(text).toContain(aspects.acting.quote);
      expect(aspects.music).toEqual({ sentiment: 'not_mentioned', quote: null });
    });

    it('shortens a very long sentence around the aspect, still word for word', async () => {
      const filler = 'and so it went on '.repeat(60);
      const text = `${filler}the acting was superb ${filler}`;
      const { quote } = (await analyze(text)).aspects.acting;

      expect(quote!.length).toBeLessThanOrEqual(500);
      expect(quote).toContain('the acting was superb');
      expect(text).toContain(quote);
    });

    it('prefers a sentence showing both sides for a mixed aspect', async () => {
      const { aspects } = await analyze('The plot is good. The plot is clever but slow.');
      expect(aspects.plot).toEqual({
        sentiment: 'mixed',
        quote: 'The plot is clever but slow.',
      });
    });
  });

  describe('spoiler', () => {
    it.each([
      ['It turns out he was the father.', 'turns out'],
      ['The hero dies.', 'dies'],
      ['The twist is that they are brothers.', 'the twist'],
      ['The ending shows her leaving.', 'the ending'],
    ])('flags "%s"', async (text, phrase) => {
      expect((await analyze(text)).spoiler).toEqual({
        isSpoiler: true,
        reason: `The review contains the phrase "${phrase}".`,
      });
    });

    it('does not flag a review without spoiler phrases', async () => {
      expect((await analyze('Great film, go see it.')).spoiler).toEqual({
        isSpoiler: false,
        reason: 'No spoiler phrases were found.',
      });
    });
  });

  describe('overall sentiment and rating mismatch', () => {
    it.each([
      ['Boring, predictable and a waste of time.', 9, 'negative', true],
      ['Boring, predictable and a waste of time.', 2, 'negative', false],
      ['A brilliant, moving masterpiece.', 2, 'positive', true],
      ['Great acting but a weak plot.', 10, 'mixed', false],
      ['I watched it on Tuesday.', 1, 'neutral', false],
    ])('"%s" rated %i -> %s, mismatch %s', async (text, rating, overall, mismatch) => {
      const result = await analyze(text, rating);
      expect(result.overallSentiment).toBe(overall);
      expect(computeRatingMismatch(result.overallSentiment, rating).isMismatch).toBe(mismatch);
    });
  });

  it('handles an empty review', async () => {
    const result = await analyze('', 1);

    for (const aspect of ASPECTS) {
      expect(result.aspects[aspect]).toEqual({ sentiment: 'not_mentioned', quote: null });
    }
    expect(result.spoiler.isSpoiler).toBe(false);
    expect(result.overallSentiment).toBe('neutral');
  });
});
