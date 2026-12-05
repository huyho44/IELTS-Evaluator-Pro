import {
  CRITERIA,
  type CriterionCode,
  type Scores,
} from './writing-evaluation.js';
import type {
  BaselineCandidate,
  BaselineContext,
} from './recommendation-baselines.js';

// The schema does not link skills to rubric criteria, so B4 uses this explicit,
// documented mapping for the seeded Writing skills. Skills not listed here map to
// no criterion and can only be chosen by the fixed-path baseline.
export const SKILL_CRITERIA: Readonly<
  Record<string, readonly CriterionCode[]>
> = {
  'demo.writing.position': ['TR'],
  'demo.writing.development': ['TR'],
  'demo.writing.progression': ['CC'],
  'demo.writing.reference': ['CC'],
  'demo.writing.collocation': ['LR'],
  'demo.writing.sentence-control': ['GRA'],
};

export type ExportItem = {
  id: string;
  title: string;
  position: number;
  skillCodes: string[];
};
export type ExportRun = {
  runId: string;
  createdAt: Date;
  // learningItemIds in rank order, exactly as stored by the implemented policy.
  proposedIds: string[];
  // candidateSnapshotJson as stored: the items that passed every eligibility rule.
  candidateSnapshot: unknown;
};
export type ExportedContext = BaselineContext & {
  runId: string;
  runCreatedAt: string;
  candidates: (BaselineCandidate & { title: string })[];
};

export function criteriaForSkills(skillCodes: string[]): CriterionCode[] {
  const codes = new Set(
    skillCodes.flatMap((code) => SKILL_CRITERIA[code] ?? []),
  );
  return CRITERIA.filter((code) => codes.has(code));
}

export function snapshotItemIds(snapshot: unknown): Set<string> {
  if (!Array.isArray(snapshot)) return new Set();
  return new Set(
    snapshot.flatMap((entry) =>
      entry &&
      typeof entry === 'object' &&
      typeof (entry as { learningItemId?: unknown }).learningItemId === 'string'
        ? [(entry as { learningItemId: string }).learningItemId]
        : [],
    ),
  );
}

export function scoresFromCriterionRows(
  rows: { code: string; score: number }[],
): Scores | null {
  const byCode = new Map(rows.map((row) => [row.code, row.score]));
  if (!CRITERIA.every((code) => Number.isFinite(byCode.get(code)))) return null;
  return Object.fromEntries(
    CRITERIA.map((code) => [code, byCode.get(code)!]),
  ) as Scores;
}

// Builds one comparison record. Eligibility comes only from the policy's own
// snapshot, so all three policies are compared on the same eligible set.
export function buildBaselineContext(input: {
  learnerId: string;
  criterionScores: Scores;
  run: ExportRun;
  items: ExportItem[];
}): ExportedContext {
  const eligible = snapshotItemIds(input.run.candidateSnapshot);
  const known = new Set(input.items.map((item) => item.id));
  const missing = [...eligible, ...input.run.proposedIds].filter(
    (id) => !known.has(id),
  );
  if (missing.length)
    throw new Error(
      `Run ${input.run.runId} references learning items that were not exported: ${[...new Set(missing)].join(', ')}`,
    );
  return {
    learnerId: input.learnerId,
    runId: input.run.runId,
    runCreatedAt: input.run.createdAt.toISOString(),
    criterionScores: input.criterionScores,
    candidates: [...input.items]
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((item) => ({
        id: item.id,
        title: item.title,
        position: item.position,
        criteria: criteriaForSkills(item.skillCodes),
        eligible: eligible.has(item.id),
      })),
    proposedIds: input.run.proposedIds,
  };
}
