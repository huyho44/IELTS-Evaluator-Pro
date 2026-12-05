import { createHash } from 'node:crypto';

// B2: turns the Writing9 public dataset (chillies/ielts-writing-task2-essays,
// CC-BY-4.0) into the evaluation JSONL format. Selection is deterministic so any
// team member can rebuild exactly the same dev/holdout files from the raw export.
export const PUBLIC_DATASET_SOURCE = {
  name: 'chillies/ielts-writing-task2-essays',
  url: 'https://huggingface.co/datasets/chillies/ielts-writing-task2-essays',
  licence: 'CC-BY-4.0',
  attribution: 'Essays and band labels originate from Writing9 (writing9.com).',
} as const;

export type RawWriting9Row = {
  essay_id: string;
  topic: string;
  question: string;
  essay_text: string;
  overall_band: number;
  task_achievement_band: number;
  coherence_cohesion_band: number;
  lexical_resource_band: number;
  grammatical_range_band: number;
};
export type PublicDatasetRow = {
  id: string;
  split: 'dev' | 'holdout';
  opportunityGroup: string;
  labelSource: 'public-dataset';
  task: string;
  text: string;
  labels: {
    overall: number;
    criteria: { TR: number; CC: number; LR: number; GRA: number };
  };
  source: { dataset: string; essayId: string; topic: string };
};
export type ExclusionReason =
  | 'MALFORMED'
  | 'INVALID_BAND'
  | 'OVERALL_INCONSISTENT_WITH_CRITERIA'
  | 'LENGTH_OUT_OF_RANGE';

export const MIN_WORDS = 150;
export const MAX_WORDS = 600;
// Overall-band strata; each split takes the same number of essays per stratum.
export const BAND_BINS = [
  { label: '<5.0', min: 0, max: 4.5 },
  { label: '5.0-5.5', min: 5, max: 5.5 },
  { label: '6.0-6.5', min: 6, max: 6.5 },
  { label: '7.0-7.5', min: 7, max: 7.5 },
  { label: '>=8.0', min: 8, max: 9 },
] as const;

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const isBand = (value: unknown, min: number): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= 9 &&
  value * 2 === Math.round(value * 2);

// Same rounding as the backend validator: mean of the four criteria to the nearest
// half band, with .25 and .75 rounding up (IELTS convention).
export function overallFromCriteria(criteria: number[]): number {
  return (
    Math.round((criteria.reduce((a, b) => a + b, 0) / criteria.length) * 2) / 2
  );
}
export function normalizeQuestion(question: string): string {
  return question.toLowerCase().replace(/\s+/g, ' ').trim();
}
export function opportunityGroupFor(question: string): string {
  return `w9-q-${sha(normalizeQuestion(question)).slice(0, 12)}`;
}
export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function screenRow(
  value: unknown,
): { ok: true; row: RawWriting9Row } | { ok: false; reason: ExclusionReason } {
  if (!value || typeof value !== 'object')
    return { ok: false, reason: 'MALFORMED' };
  const row = value as Partial<RawWriting9Row>;
  if (
    typeof row.essay_id !== 'string' ||
    !row.essay_id.trim() ||
    typeof row.question !== 'string' ||
    !row.question.trim() ||
    typeof row.essay_text !== 'string' ||
    !row.essay_text.trim()
  )
    return { ok: false, reason: 'MALFORMED' };
  const criteria = [
    row.task_achievement_band,
    row.coherence_cohesion_band,
    row.lexical_resource_band,
    row.grammatical_range_band,
  ];
  if (!isBand(row.overall_band, 0) || !criteria.every((c) => isBand(c, 1)))
    return { ok: false, reason: 'INVALID_BAND' };
  if (overallFromCriteria(criteria as number[]) !== row.overall_band)
    return { ok: false, reason: 'OVERALL_INCONSISTENT_WITH_CRITERIA' };
  const words = wordCount(row.essay_text);
  if (words < MIN_WORDS || words > MAX_WORDS)
    return { ok: false, reason: 'LENGTH_OUT_OF_RANGE' };
  return {
    ok: true,
    row: { ...row, topic: row.topic ?? '' } as RawWriting9Row,
  };
}

function binOf(overall: number): number {
  return BAND_BINS.findIndex((b) => overall >= b.min && overall <= b.max);
}

// Picks at most one essay per question so dev and holdout never share a prompt,
// fills holdout first, then dev, with an equal quota per overall-band stratum.
export function selectSplits(
  rows: RawWriting9Row[],
  options: { holdoutPerBin: number; devPerBin: number; seed: string },
): PublicDatasetRow[] {
  const groups = new Map<string, RawWriting9Row[]>();
  for (const row of rows) {
    const key = opportunityGroupFor(row.question);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const orderedGroups = [...groups.entries()].sort(
    (a, b) =>
      sha(`${options.seed}:${a[0]}`).localeCompare(
        sha(`${options.seed}:${b[0]}`),
      ) || a[0].localeCompare(b[0]),
  );
  const quotas = {
    holdout: BAND_BINS.map(() => options.holdoutPerBin),
    dev: BAND_BINS.map(() => options.devPerBin),
  };
  const selected: PublicDatasetRow[] = [];
  for (const split of ['holdout', 'dev'] as const) {
    for (const [group, members] of orderedGroups) {
      if (selected.some((s) => s.opportunityGroup === group)) continue;
      const candidate = [...members]
        .sort((a, b) =>
          sha(`${options.seed}:${a.essay_id}`).localeCompare(
            sha(`${options.seed}:${b.essay_id}`),
          ),
        )
        .find((row) => quotas[split][binOf(row.overall_band)] > 0);
      if (!candidate) continue;
      quotas[split][binOf(candidate.overall_band)]--;
      selected.push({
        id: `w9-${candidate.essay_id}`,
        split,
        opportunityGroup: group,
        labelSource: 'public-dataset',
        task: candidate.question.trim(),
        text: candidate.essay_text,
        labels: {
          overall: candidate.overall_band,
          criteria: {
            TR: candidate.task_achievement_band,
            CC: candidate.coherence_cohesion_band,
            LR: candidate.lexical_resource_band,
            GRA: candidate.grammatical_range_band,
          },
        },
        source: {
          dataset: PUBLIC_DATASET_SOURCE.name,
          essayId: candidate.essay_id,
          topic: candidate.topic,
        },
      });
      if (quotas[split].every((q) => q === 0)) break;
    }
    if (quotas[split].some((q) => q > 0))
      throw new Error(
        `Not enough eligible questions to fill the ${split} quota per band stratum`,
      );
  }
  return selected;
}
