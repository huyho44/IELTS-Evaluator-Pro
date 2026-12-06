import { readFile, writeFile } from 'node:fs/promises';

// B3/B5: merges evaluation reports (one per pipeline/split) into a Markdown table
// with aggregates only. It never copies essay text, predictions or labels, so the
// output can be committed to docs/evaluation/results/.
// Usage:
//   npx tsx scripts/summarize-evaluation.ts --dataset private/essays.jsonl --output ../docs/evaluation/results/b3-results.md private/live-holdout-proposed.json private/live-holdout-baseline.json
const CRITERIA = ['TR', 'CC', 'LR', 'GRA'] as const;
type Scores = Record<(typeof CRITERIA)[number], number>;
type Result = {
  id: string;
  valid: boolean;
  predicted?: { overall: number; criteria: Scores };
  absoluteErrors?: { overall: number; criteria: Scores };
};
type Report = {
  generatedAt: string;
  split: string;
  pipeline?: string;
  mode: string;
  model: string | null;
  promptVersion: string;
  promptSha256: string;
  datasetSha256: string;
  evaluationType: string;
  rubric: { code: string; versionNo: number };
  attempted: number;
  valid: number;
  validCoverage: number | null;
  errorCounts: Record<string, number>;
  maeOverall: number | null;
  maeByCriterion: Scores;
  largeOverallErrorsAboveOneBand: number;
  evidenceAnchors: {
    total: number;
    valid: number;
    validityRate: number | null;
  };
  latencyMs: { mean: number | null; p95: number | null };
  usage: {
    inputTokens: number;
    outputTokens: number;
    rowsWithUnknownUsage: number;
  };
  limitations: string[];
  results: Result[];
};

const args = process.argv.slice(2);
function option(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
}
const fmt = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined ? 'n/a' : value.toFixed(digits);
const pct = (value: number | null | undefined) =>
  value === null || value === undefined
    ? 'n/a'
    : `${(value * 100).toFixed(1)}%`;
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

async function main() {
  const output = option('output');
  const datasetFile = option('dataset');
  // Only --dataset and --output take a value; every other bare argument is a report.
  const files = args.filter(
    (arg, i) =>
      !arg.startsWith('--') &&
      args[i - 1] !== '--dataset' &&
      args[i - 1] !== '--output',
  );
  if (!output || !datasetFile || !files.length)
    throw new Error('Usage: --dataset <jsonl> --output <md> <report.json>...');
  const labels = new Map<string, { overall: number; criteria: Scores }>();
  for (const line of (await readFile(datasetFile, 'utf8')).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as {
      id: string;
      labels: { overall: number; criteria: Scores };
    };
    labels.set(row.id, row.labels);
  }
  const reports = await Promise.all(
    files.map(
      async (file) => JSON.parse(await readFile(file, 'utf8')) as Report,
    ),
  );

  const rows = reports.map((r) => {
    const valid = r.results.filter((x) => x.valid && x.predicted);
    const signed = (
      pick: (s: { overall: number; criteria: Scores }) => number,
    ) => mean(valid.map((x) => pick(x.predicted!) - pick(labels.get(x.id)!)));
    const within = (limit: number) =>
      valid.length
        ? valid.filter((x) => x.absoluteErrors!.overall <= limit).length /
          valid.length
        : null;
    return {
      r,
      validCount: valid.length,
      biasOverall: signed((s) => s.overall),
      biasByCriterion: Object.fromEntries(
        CRITERIA.map((c) => [c, signed((s) => s.criteria[c])]),
      ) as Scores,
      exact: within(0),
      withinHalf: within(0.5),
      withinOne: within(1),
      predictedSd: (() => {
        const values = valid.map((x) => x.predicted!.overall);
        const m = mean(values);
        return m === null
          ? null
          : Math.sqrt(mean(values.map((v) => (v - m) ** 2))!);
      })(),
      labelSd: (() => {
        const values = valid.map((x) => labels.get(x.id)!.overall);
        const m = mean(values);
        return m === null
          ? null
          : Math.sqrt(mean(values.map((v) => (v - m) ** 2))!);
      })(),
    };
  });

  const head = (cols: string[]) =>
    `| ${cols.join(' | ')} |\n|${cols.map(() => '---').join('|')}|`;
  const name = (r: Report) => `${r.split} / ${r.pipeline ?? 'proposed'}`;
  const lines: string[] = [
    '# B3 grading evaluation results',
    '',
    `Generated ${new Date().toISOString()} from ${reports.length} report(s). Aggregates only: no essay text, predictions or labels are included.`,
    '',
    '## Run configuration',
    '',
    head([
      'Run',
      'Mode',
      'Model',
      'Prompt version',
      'Prompt SHA-256',
      'Rubric',
      'Dataset SHA-256',
      'Label type',
    ]),
    ...rows.map(
      ({ r }) =>
        `| ${name(r)} | ${r.mode} | ${r.model ?? 'n/a'} | ${r.promptVersion} | \`${r.promptSha256.slice(0, 12)}\` | ${r.rubric.code} v${r.rubric.versionNo} | \`${r.datasetSha256.slice(0, 12)}\` | ${r.evaluationType} |`,
    ),
    '',
    '## Accuracy against dataset labels',
    '',
    head([
      'Run',
      'Valid / attempted',
      'MAE overall',
      'MAE TR',
      'MAE CC',
      'MAE LR',
      'MAE GRA',
      'Exact',
      'Within 0.5',
      'Within 1.0',
      '>1 band errors',
    ]),
    ...rows.map(
      ({ r, exact, withinHalf, withinOne }) =>
        `| ${name(r)} | ${r.valid} / ${r.attempted} (${pct(r.validCoverage)}) | ${fmt(r.maeOverall)} | ${CRITERIA.map((c) => fmt(r.maeByCriterion[c])).join(' | ')} | ${pct(exact)} | ${pct(withinHalf)} | ${pct(withinOne)} | ${r.largeOverallErrorsAboveOneBand} |`,
    ),
    '',
    'Bias is mean(predicted - label); negative means the model scores lower than the dataset. SD compares the spread of predicted and labelled overall bands on the same essays.',
    '',
    head([
      'Run',
      'Bias overall',
      'Bias TR',
      'Bias CC',
      'Bias LR',
      'Bias GRA',
      'SD predicted',
      'SD labels',
    ]),
    ...rows.map(
      ({ r, biasOverall, biasByCriterion, predictedSd, labelSd }) =>
        `| ${name(r)} | ${fmt(biasOverall)} | ${CRITERIA.map((c) => fmt(biasByCriterion[c])).join(' | ')} | ${fmt(predictedSd)} | ${fmt(labelSd)} |`,
    ),
    '',
    '## Evidence, reliability and cost drivers',
    '',
    head([
      'Run',
      'Anchors valid / total',
      'Anchor validity',
      'Errors',
      'Latency mean (s)',
      'Latency p95 (s)',
      'Input tokens',
      'Output tokens',
      'Rows without usage',
    ]),
    ...rows.map(
      ({ r }) =>
        `| ${name(r)} | ${r.evidenceAnchors.valid} / ${r.evidenceAnchors.total} | ${pct(r.evidenceAnchors.validityRate)} | ${
          Object.entries(r.errorCounts)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ') || 'none'
        } | ${fmt(r.latencyMs.mean === null ? null : r.latencyMs.mean / 1000, 1)} | ${fmt(r.latencyMs.p95 === null ? null : r.latencyMs.p95 / 1000, 1)} | ${r.usage.inputTokens} | ${r.usage.outputTokens} | ${r.usage.rowsWithUnknownUsage} |`,
    ),
    '',
    '## Limitations reported by the runner',
    '',
    ...[...new Set(reports.flatMap((r) => r.limitations))].map((l) => `- ${l}`),
    '',
  ];
  await writeFile(output, lines.join('\n'), {
    flag: args.includes('--overwrite') ? 'w' : 'wx',
  });
  console.log(`Summary written: ${output}`);
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Summary failed');
  process.exitCode = 1;
});
