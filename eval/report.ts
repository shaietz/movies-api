/**
 * Compares the saved answers with the golden set and writes report.md next to them.
 * It never calls a model, so after correcting a label just run `npm run eval:report`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASPECTS } from '../src/modules/analysis/analysis.schema';
import { ANALYZER_NAMES } from '../src/modules/analysis/analysis.types';
import { GOLDEN_SET, type GoldenReview } from './dataset/golden';
import {
  computeMetrics,
  expectedFields,
  FIELD_NAMES,
  PASS_THRESHOLD,
  predictedFields,
  wrongFields,
  type Metrics,
  type Scored,
} from './metrics';
import type { EvalResults } from './predictions';

export const RESULTS_DIR = join(__dirname, 'results');

interface Version {
  name: string;
  model: string | null;
  scored: Scored[];
}

const percent = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`);
const score = (v: number | null) => (v === null ? '-' : v.toFixed(2));
const duration = (ms: number | null) => {
  if (ms === null) return '-';
  return ms < 1000 ? `${ms.toFixed(1)} ms` : `${(ms / 1000).toFixed(1)} s`;
};

const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
const table = (header: string[], rows: string[][]) =>
  [row(header), row(header.map(() => '---')), ...rows.map(row)].join('\n');

function loadVersions(dir: string): Version[] {
  return ANALYZER_NAMES.map((name) => join(dir, `${name}.json`))
    .filter((file) => existsSync(file))
    .map((file) => {
      const { analyzer, model, predictions } = JSON.parse(
        readFileSync(file, 'utf8'),
      ) as EvalResults;
      const byId = new Map(GOLDEN_SET.map((g) => [g.id, g]));
      return {
        name: analyzer,
        model,
        scored: predictions.flatMap((prediction) => {
          const golden = byId.get(prediction.reviewId);
          return golden ? [{ golden, prediction }] : [];
        }),
      };
    });
}

function metricsTable(versions: Version[], split?: GoldenReview['split']): string {
  const metrics = versions.map(({ scored }) =>
    computeMetrics(scored.filter((s) => !split || s.golden.split === split)),
  );
  const line = (label: string, get: (m: Metrics) => string) => [label, ...metrics.map(get)];
  return table(
    ['Metric', ...versions.map((v) => v.name)],
    [
      line('Reviews x runs', (m) => `${m.reviews} x ${m.runs}`),
      line(`**Reviews passed (target ${percent(PASS_THRESHOLD)})**`, (m) => percent(m.passRate)),
      ...ASPECTS.map((a) =>
        line(
          `${a}: accuracy / F1`,
          (m) => `${percent(m.aspects[a].accuracy)} / ${score(m.aspects[a].f1)}`,
        ),
      ),
      line(
        '**All aspects: accuracy / F1**',
        (m) => `${percent(m.aspectAccuracy)} / ${score(m.aspectF1)}`,
      ),
      line('**Spoiler F1**', (m) => score(m.spoilerF1)),
      line('**Mismatch F1**', (m) => score(m.mismatchF1)),
      line('Overall sentiment accuracy', (m) => percent(m.overallAccuracy)),
      line('Quotes found in the review', (m) => percent(m.quotesFound)),
      line('Valid on the first answer', (m) => percent(m.firstAnswerValid)),
      line('Failed analyses', (m) => percent(m.failed)),
      line('Same answer in every run', (m) => percent(m.stability)),
      line('Latency p50 / p95', (m) => `${duration(m.latencyP50)} / ${duration(m.latencyP95)}`),
    ],
  );
}

function categoryTable(versions: Version[]): string {
  const categories = [...new Set(GOLDEN_SET.map((g) => g.category))];
  return table(
    ['Category', ...versions.map((v) => v.name)],
    categories.map((category) => [
      category,
      ...versions.map(({ scored }) => {
        const rows = scored.filter((s) => s.golden.category === category);
        const wrong = rows.reduce((total, s) => total + wrongFields(s).length, 0);
        return rows.length === 0 ? '-' : (wrong / rows.length).toFixed(1);
      }),
    ]),
  );
}

/** Reviews (first run) where the versions gave different answers. Input for failure analysis. */
function disagreements(versions: Version[]): string {
  const sections = GOLDEN_SET.flatMap((golden) => {
    const answers = versions.flatMap(({ name, scored }) => {
      const first = scored.find((s) => s.golden.id === golden.id && s.prediction.run === 1);
      return first ? [{ name, fields: predictedFields(first), error: first.prediction.error }] : [];
    });
    const different = FIELD_NAMES.filter((f) => new Set(answers.map((a) => a.fields[f])).size > 1);
    if (different.length === 0) return [];

    const expected = expectedFields(golden);
    const text = golden.text === '' ? '(empty)' : golden.text;
    return [
      `### ${golden.id} (${golden.category}, rated ${golden.rating})\n\n> ${text}\n\n` +
        table(
          ['Field', 'Expected', ...answers.map((a) => a.name)],
          different.map((f) => [
            f,
            expected[f],
            ...answers.map((a) =>
              a.fields[f] === expected[f] ? a.fields[f] : `**${a.fields[f]}**`,
            ),
          ]),
        ),
    ];
  });
  return sections.length > 0 ? sections.join('\n\n') : 'None.';
}

export function buildReport(versions: Version[]): string {
  const model = versions.find((v) => v.model)?.model;
  return `# Evaluation results

Generated by \`npm run eval:report\`. Do not edit by hand.${model ? ` Model: \`${model}\`.` : ''}

F1 ignores correct "nothing here" answers (not_mentioned / no), so it can't be raised by never claiming anything.

An answer passes with at most 1 of its 8 graded fields wrong. A review passes when at least ${percent(PASS_THRESHOLD)} of its runs pass.

## Test set

The numbers for the comparison. No prompt or rule may be changed because of these reviews.

${metricsTable(versions, 'test')}

## Dev set

${metricsTable(versions, 'dev')}

## Wrong fields per review, by category

Out of ${FIELD_NAMES.length} graded fields. Lower is better. Dev and test together.

${categoryTable(versions)}

## Reviews where the versions disagree

First run only. Wrong answers are in bold.

${disagreements(versions)}
`;
}

export function writeReport(dir: string): void {
  const versions = loadVersions(dir);
  if (versions.length === 0) throw new Error(`No results in ${dir}. Run \`npm run eval\` first.`);
  const file = join(dir, 'report.md');
  writeFileSync(file, buildReport(versions));
  console.log(`\nTest set:\n\n${metricsTable(versions, 'test')}\n\nFull report: ${file}`);
}

if (require.main === module) writeReport(RESULTS_DIR);
