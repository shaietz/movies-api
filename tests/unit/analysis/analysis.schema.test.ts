import {
  ASPECTS,
  analyzerOutputJsonSchema,
  analyzerOutputSchema,
  type AnalyzerOutput,
} from '../../../src/modules/analysis/analysis.schema';

/** A valid analyzer answer: acting praised, the rest not mentioned. */
function validOutput(): AnalyzerOutput {
  return {
    aspects: {
      acting: { sentiment: 'positive', quote: 'The cast is superb.' },
      plot: { sentiment: 'not_mentioned', quote: null },
      directing: { sentiment: 'not_mentioned', quote: null },
      cinematography: { sentiment: 'not_mentioned', quote: null },
      music: { sentiment: 'not_mentioned', quote: null },
    },
    spoiler: { isSpoiler: false, reason: 'It does not reveal any plot details.' },
    overallSentiment: 'positive',
  };
}

describe('analyzerOutputSchema', () => {
  it('accepts a valid answer', () => {
    expect(analyzerOutputSchema.parse(validOutput())).toEqual(validOutput());
  });

  it('covers exactly the five aspects from the assignment', () => {
    expect(ASPECTS).toEqual(['acting', 'plot', 'directing', 'cinematography', 'music']);
  });

  it.each(ASPECTS)('rejects an answer that leaves out %s', (aspect) => {
    const output = validOutput();
    delete (output.aspects as Partial<AnalyzerOutput['aspects']>)[aspect];
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('rejects an unknown aspect', () => {
    const output = { ...validOutput(), aspects: { ...validOutput().aspects, costumes: {} } };
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('rejects an unknown sentiment', () => {
    const output = validOutput();
    (output.aspects.plot as { sentiment: string }).sentiment = 'great';
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('requires a quote for a mentioned aspect', () => {
    const output = validOutput();
    output.aspects.plot = { sentiment: 'negative', quote: null };
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);

    output.aspects.plot = { sentiment: 'negative', quote: '   ' };
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('does not allow a quote for an aspect that is not mentioned', () => {
    const output = validOutput();
    output.aspects.music = { sentiment: 'not_mentioned', quote: 'Great soundtrack.' };
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('requires a spoiler reason', () => {
    const output = validOutput();
    output.spoiler.reason = '';
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('rejects an unknown overall sentiment', () => {
    const output = { ...validOutput(), overallSentiment: 'amazing' };
    expect(analyzerOutputSchema.safeParse(output).success).toBe(false);
  });

  it('trims quotes and the spoiler reason', () => {
    const output = validOutput();
    output.aspects.acting.quote = '  The cast is superb.  ';
    output.spoiler.reason = ' No plot details. ';
    const parsed = analyzerOutputSchema.parse(output);
    expect(parsed.aspects.acting.quote).toBe('The cast is superb.');
    expect(parsed.spoiler.reason).toBe('No plot details.');
  });
});

describe('analyzerOutputJsonSchema', () => {
  // This is what the LLM client sends to Ollama as the structured-output format.
  const schema = analyzerOutputJsonSchema() as {
    type: string;
    required: string[];
    properties: {
      aspects: { required: string[]; properties: Record<string, { properties: object }> };
      overallSentiment: { enum: string[] };
    };
  };

  it('describes the same structure as the Zod schema', () => {
    expect(schema.type).toBe('object');
    expect(schema.required.sort()).toEqual(['aspects', 'overallSentiment', 'spoiler']);
    expect(schema.properties.aspects.required.sort()).toEqual([...ASPECTS].sort());
    expect(schema.properties.overallSentiment.enum).toEqual([
      'positive',
      'negative',
      'mixed',
      'neutral',
    ]);
  });
});
