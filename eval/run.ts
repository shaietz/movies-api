/**
 * Runs the golden set through the analyzers with Promptfoo and saves the answers.
 *
 *   npm run eval                                  all versions, 1 run
 *   npm run eval -- --runs 3                      3 runs each, to measure stability
 *   npm run eval -- rules llm-basic               only these versions
 *   npm run eval -- llm-improved --split dev      only the dev reviews (while changing a prompt)
 *   npm run eval -- --limit 3                     a quick try
 *
 * Full runs are saved in eval/results and feed `npm run eval:report`. Partial runs go to
 * eval/results/partial, so they never replace the real numbers.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ANALYZER_NAMES, type AnalyzerName } from '../src/modules/analysis/analysis.types';
import { createAnalyzer } from '../src/modules/analysis/analyzer.factory';
import type { EvalResults, Prediction } from './predictions';
import { RESULTS_DIR, writeReport } from './report';

/** Pinned and run through npx: it is large, and only the eval needs it. */
const PROMPTFOO = 'promptfoo@0.128.0';

interface PromptfooOutput {
  results: { results: { response?: { output?: Omit<Prediction, 'run'> }; error?: string }[] };
}

function parseOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      runs: { type: 'string', default: '1' },
      split: { type: 'string' },
      limit: { type: 'string' },
    },
  });
  const unknown = positionals.filter((p) => !ANALYZER_NAMES.includes(p as AnalyzerName));
  if (unknown.length > 0) throw new Error(`Unknown analyzer: ${unknown.join(', ')}`);

  const positiveInt = (name: string, value: string) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer`);
    return n;
  };
  if (values.split && !['dev', 'test'].includes(values.split)) {
    throw new Error('--split must be dev or test');
  }
  return {
    analyzers: positionals.length > 0 ? (positionals as AnalyzerName[]) : [...ANALYZER_NAMES],
    runs: positiveInt('runs', values.runs),
    split: values.split,
    limit: values.limit ? positiveInt('limit', values.limit) : undefined,
  };
}

/** One pass over the reviews, one at a time: parallel requests would distort the latency. */
function runPass(
  analyzer: AnalyzerName,
  outputFile: string,
  filter: { split?: string; limit?: number },
): Omit<Prediction, 'run'>[] {
  const { status, error } = spawnSync(
    'npx',
    [
      ...['--yes', PROMPTFOO, 'eval', '-c', 'eval/promptfooconfig.yaml'],
      ...['--filter-providers', `^${analyzer}$`],
      ...['-j', '1', '--no-cache', '--no-table', '-o', outputFile],
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        EVAL_SPLIT: filter.split ?? '',
        EVAL_LIMIT: filter.limit ? String(filter.limit) : '',
        PROMPTFOO_DISABLE_TELEMETRY: '1',
        PROMPTFOO_DISABLE_UPDATE: '1',
        // Wrong answers are what we measure, not a reason to stop.
        PROMPTFOO_FAILED_TEST_EXIT_CODE: '0',
      },
    },
  );
  if (error) throw error;
  if (status !== 0) throw new Error(`Promptfoo stopped with exit code ${status}`);

  const { results } = (JSON.parse(readFileSync(outputFile, 'utf8')) as PromptfooOutput).results;
  return results.map(({ response, error: rowError }) => {
    if (!response?.output) throw new Error(`Promptfoo returned a row without output: ${rowError}`);
    return response.output;
  });
}

async function main() {
  const { analyzers, runs, split, limit } = parseOptions();
  const dir = split || limit ? join(RESULTS_DIR, 'partial') : RESULTS_DIR;
  mkdirSync(dir, { recursive: true });

  for (const name of analyzers) {
    const analyzer = createAnalyzer(name);
    if (analyzer.model) {
      console.log(`\nLoading ${analyzer.model} for ${name}...`);
      // Loads the model before the clock starts, and stops here if it isn't available.
      await analyzer.analyze({ text: 'A nice film.', rating: 7 });
    }

    const predictions: Prediction[] = [];
    for (let run = 1; run <= runs; run += 1) {
      console.log(`\n=== ${name}, run ${run} of ${runs} ===`);
      const promptfooFile = join(dir, 'promptfoo.tmp.json');
      const pass = runPass(name, promptfooFile, { split, limit });
      rmSync(promptfooFile);
      predictions.push(...pass.map((p) => ({ ...p, run })));

      // Saved after every pass, so a long evaluation can be stopped without losing it all.
      const results: EvalResults = {
        analyzer: name,
        model: analyzer.model ?? null,
        finishedAt: new Date().toISOString(),
        predictions,
      };
      writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(results, null, 2)}\n`);
    }
  }
  writeReport(dir);
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
