# Evaluation

Measures the three analyzer versions on the same labelled reviews, using [Promptfoo](https://www.promptfoo.dev). Unlike `npm test`, this calls the real model.

```bash
npm run eval                              # every version, once
npm run eval -- --runs 3                  # three runs each, to measure stability
npm run eval -- llm-improved --split dev  # while working on a prompt
npm run eval:report                       # recompute the metrics, no model calls
npm run eval:view                         # browse the answers in Promptfoo's UI
```

Needs Ollama running with `OLLAMA_MODEL`, and Node 22.22+ or 24.15+ (required by Promptfoo).
Compare versions only when they ran on the same model and the same machine.

## Files

- `dataset/reviews.json`: 50 labelled reviews
- `promptfoo/`: the glue: analyzers as providers, reviews as test cases, labels as an assertion
- `metrics.ts`: accuracy, F1, stability and latency
- `results/<version>.json`: every answer. `results/report.md`: the tables and disagreements

## Labels

The reviews and first labels were drafted with AI and must be checked by a person.

- **aspects:** only what the review _judges_. Describing an aspect without an opinion doesn't count. Praise and criticism of the same aspect is `mixed`.
  - `plot` includes the script, dialogue, characters and ending. `cinematography` includes camera, lighting and images.
- **isSpoiler:** would someone who hasn't seen the movie learn an important event, a secret or the ending? The premise and "the ending was great" are not spoilers.
- **overallSentiment:** from the text alone, without the rating. `neutral` means no opinion.
- **isMismatch:** would a person say the rating contradicts the text?

## Pass threshold

Set before any LLM version was scored on the test set, so don't adjust it to fit the results:

- an **answer** passes with at most 1 of its 8 graded fields wrong
- a **review** passes when at least 90% of its runs pass (with 3 runs, all of them)
- a **version** is ready for production when at least 90% of the test reviews pass

## Dev and test

Use the `dev` reviews (15) while changing prompts or rules. The `test` reviews (35) are only for the final comparison: changing something because of them makes their score meaningless. Reviews used as prompt examples must not be in either; a unit test checks this.

With 35 test reviews, one review is almost 3%, so small differences between versions mean little.
