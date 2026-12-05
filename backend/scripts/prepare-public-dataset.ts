import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import {
  BAND_BINS,
  MAX_WORDS,
  MIN_WORDS,
  PUBLIC_DATASET_SOURCE,
  screenRow,
  selectSplits,
  type ExclusionReason,
  type RawWriting9Row,
} from '../src/evaluation/public-dataset.js';

// B2: builds private/essays.jsonl (dev + holdout) from a JSONL export of the
// Writing9 public dataset. Input/output contain essays: keep both in private/.
// Usage:
//   npx tsx scripts/prepare-public-dataset.ts --input private/raw/writing9.jsonl --output private/essays.jsonl
const args = process.argv.slice(2);
function option(name: string, fallback?: string): string {
  const index = args.indexOf(`--${name}`);
  const value = index === -1 ? fallback : args[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`--${name} requires a value`);
  return value;
}
function positiveInt(name: string, fallback: string): number {
  const value = Number(option(name, fallback));
  if (!Number.isInteger(value) || value < 1)
    throw new Error(`--${name} must be a positive integer`);
  return value;
}

async function main() {
  const input = option('input');
  const output = option('output');
  const manifestPath = output.replace(/\.jsonl$/i, '') + '.manifest.json';
  const seed = option('seed', 'ielts-evaluator-pro-b2-v1');
  const holdoutPerBin = positiveInt('holdout-per-bin', '6');
  const devPerBin = positiveInt('dev-per-bin', '4');
  const flag = args.includes('--overwrite') ? 'w' : 'wx';

  const source = await readFile(input);
  const lines = source
    .toString('utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim());
  const excluded: Record<ExclusionReason, number> = {
    MALFORMED: 0,
    INVALID_BAND: 0,
    OVERALL_INCONSISTENT_WITH_CRITERIA: 0,
    LENGTH_OUT_OF_RANGE: 0,
  };
  const eligible: RawWriting9Row[] = [];
  for (const line of lines) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      excluded.MALFORMED++;
      continue;
    }
    const screened = screenRow(parsed);
    if (screened.ok) eligible.push(screened.row);
    else excluded[screened.reason]++;
  }
  const selected = selectSplits(eligible, { holdoutPerBin, devPerBin, seed });

  await writeFile(
    output,
    selected.map((row) => JSON.stringify(row)).join('\n') + '\n',
    { flag },
  );
  const bySplit = (split: 'dev' | 'holdout') =>
    selected.filter((row) => row.split === split);
  const manifest = {
    generatedAt: new Date().toISOString(),
    source: PUBLIC_DATASET_SOURCE,
    labelSource: 'public-dataset',
    labelProvenance:
      'The dataset card does not state who assigned the band scores; the accompanying feedback fields are named gpt_*. Treat labels as unverified third-party (possibly automated) scores, not examiner judgments.',
    inputSha256: createHash('sha256').update(source).digest('hex'),
    outputSha256: createHash('sha256')
      .update(await readFile(output))
      .digest('hex'),
    seed,
    inclusion: {
      wordsMin: MIN_WORDS,
      wordsMax: MAX_WORDS,
      overallMustEqualRoundedMeanOfCriteria: true,
      onePromptPerSelectedEssay: true,
    },
    rawRows: lines.length,
    eligibleRows: eligible.length,
    excluded,
    strata: BAND_BINS.map((bin) => bin.label),
    perStratum: { holdout: holdoutPerBin, dev: devPerBin },
    counts: {
      holdout: bySplit('holdout').length,
      dev: bySplit('dev').length,
    },
    overallBandDistribution: Object.fromEntries(
      (['holdout', 'dev'] as const).map((split) => [
        split,
        bySplit(split).reduce<Record<string, number>>((acc, row) => {
          const key = row.labels.overall.toFixed(1);
          acc[key] = (acc[key] ?? 0) + 1;
          return acc;
        }, {}),
      ]),
    ),
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', {
    flag,
  });
  console.log(
    JSON.stringify(
      {
        output,
        manifest: manifestPath,
        ...manifest.counts,
        eligibleRows: eligible.length,
        excluded,
      },
      null,
      2,
    ),
  );
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Preparation failed');
  process.exitCode = 1;
});
