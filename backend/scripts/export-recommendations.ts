import 'dotenv/config';
import { writeFile } from 'node:fs/promises';
import { PrismaService } from '../src/prisma.service.js';
import {
  buildBaselineContext,
  scoresFromCriterionRows,
  snapshotItemIds,
  type ExportedContext,
} from '../src/evaluation/recommendation-export.js';

// B4: exports, for each learner, the latest recommendation run produced by the
// implemented policy plus the official criterion scores published before that run.
// Read-only: it never creates runs or changes learner data. The output contains
// learner UUIDs and item titles (no names, emails or essays); keep it in private/.
const args = process.argv.slice(2);
function option(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`--${name} requires a value`);
  return value;
}

async function main() {
  const output = option('output');
  if (!output)
    throw new Error(
      'Provide --output path; existing files are protected unless --overwrite is explicit',
    );
  const prisma = new PrismaService();
  try {
    const runs = await prisma.recommendationRun.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        recommendationItems: {
          orderBy: { rank: 'asc' },
          select: { learningItemId: true },
        },
      },
    });
    const latestByLearner = new Map<string, (typeof runs)[number]>();
    for (const run of runs)
      if (!latestByLearner.has(run.learnerId))
        latestByLearner.set(run.learnerId, run);

    const records: ExportedContext[] = [];
    const skipped: { learnerId: string; reason: string }[] = [];
    for (const [learnerId, run] of latestByLearner) {
      // Official = current, published accepted assessment, as of the run time.
      const accepted = await prisma.acceptedAssessment.findMany({
        where: {
          isCurrent: true,
          publishedAt: { not: null, lte: run.createdAt },
          result: { revision: { attempt: { learnerId } } },
        },
        orderBy: { publishedAt: 'desc' },
        include: {
          result: {
            include: {
              criterionScores: {
                include: { criterion: { select: { code: true } } },
              },
            },
          },
        },
      });
      const criterionScores = accepted
        .map((a) =>
          scoresFromCriterionRows(
            a.result.criterionScores.map((s) => ({
              code: s.criterion.code,
              score: s.score.toNumber(),
            })),
          ),
        )
        .find((scores) => scores !== null);
      if (!criterionScores) {
        skipped.push({
          learnerId,
          reason: 'NO_OFFICIAL_WRITING_RESULT_BEFORE_RUN',
        });
        continue;
      }
      const proposedIds = run.recommendationItems.map((i) => i.learningItemId);
      const referencedIds = [
        ...snapshotItemIds(run.candidateSnapshotJson),
        ...proposedIds,
      ];
      const items = await prisma.learningItem.findMany({
        where: {
          OR: [
            {
              course: { enrollments: { some: { learnerId } } },
              learningItemSkills: { some: {} },
            },
            { id: { in: referencedIds } },
          ],
        },
        include: {
          learningItemSkills: {
            include: { skill: { select: { code: true } } },
          },
        },
      });
      records.push(
        buildBaselineContext({
          learnerId,
          criterionScores,
          run: {
            runId: run.id,
            createdAt: run.createdAt,
            proposedIds,
            candidateSnapshot: run.candidateSnapshotJson,
          },
          items: items.map((item) => ({
            id: item.id,
            title: item.title,
            position: item.position,
            skillCodes: item.learningItemSkills.map((t) => t.skill.code),
          })),
        }),
      );
    }

    await writeFile(
      output,
      records.map((r) => JSON.stringify(r)).join('\n') +
        (records.length ? '\n' : ''),
      { flag: args.includes('--overwrite') ? 'w' : 'wx' },
    );
    console.log(
      JSON.stringify(
        {
          output,
          learnersWithRuns: latestByLearner.size,
          exported: records.length,
          skipped,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Export failed');
  process.exitCode = 1;
});
