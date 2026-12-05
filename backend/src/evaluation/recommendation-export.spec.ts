import { describe, expect, it } from 'vitest';
import { compareRecommendationBaselines } from './recommendation-baselines.js';
import {
  buildBaselineContext,
  criteriaForSkills,
  scoresFromCriterionRows,
  snapshotItemIds,
} from './recommendation-export.js';

const items = [
  {
    id: 'item-reference',
    title: 'Clear references',
    position: 3,
    skillCodes: ['demo.writing.reference'],
  },
  {
    id: 'item-position',
    title: 'State a position',
    position: 1,
    skillCodes: ['demo.writing.position'],
  },
  {
    id: 'item-reading',
    title: 'Reading detail',
    position: 2,
    skillCodes: ['demo.reading.detail'],
  },
];
const run = {
  runId: 'run-1',
  createdAt: new Date('2026-12-05T08:00:00.000Z'),
  proposedIds: ['item-reference'],
  candidateSnapshot: [
    { learningItemId: 'item-reference', totalScore: 0.8 },
    { learningItemId: 'item-position', totalScore: 0.5 },
  ],
};

describe('recommendation export for B4', () => {
  it('maps seeded writing skills to rubric criteria in TR/CC/LR/GRA order', () => {
    expect(
      criteriaForSkills([
        'demo.writing.sentence-control',
        'demo.writing.position',
      ]),
    ).toEqual(['TR', 'GRA']);
    expect(criteriaForSkills(['demo.reading.detail'])).toEqual([]);
  });
  it('reads eligibility only from the stored candidate snapshot', () => {
    expect([...snapshotItemIds(run.candidateSnapshot)]).toEqual([
      'item-reference',
      'item-position',
    ]);
    expect(snapshotItemIds(null).size).toBe(0);
    expect(snapshotItemIds([{ other: 1 }, 'x']).size).toBe(0);
  });
  it('requires all four official criterion scores', () => {
    expect(
      scoresFromCriterionRows([
        { code: 'TR', score: 6 },
        { code: 'CC', score: 5 },
        { code: 'LR', score: 6.5 },
        { code: 'GRA', score: 6 },
      ]),
    ).toEqual({ TR: 6, CC: 5, LR: 6.5, GRA: 6 });
    expect(scoresFromCriterionRows([{ code: 'TR', score: 6 }])).toBeNull();
  });
  it('builds a record the baseline comparison accepts, with the real proposed ids', () => {
    const context = buildBaselineContext({
      learnerId: 'learner-1',
      criterionScores: { TR: 6, CC: 5, LR: 6, GRA: 6 },
      run,
      items,
    });
    expect(
      context.candidates.map((c) => [c.id, c.eligible, c.criteria]),
    ).toEqual([
      ['item-position', true, ['TR']],
      ['item-reading', false, []],
      ['item-reference', true, ['CC']],
    ]);
    const comparison = compareRecommendationBaselines(context);
    expect(comparison.proposed.ids).toEqual(['item-reference']);
    expect(comparison.proposed.ineligibleOrUnknownIds).toEqual([]);
    expect(comparison.lowestCriterion.ids).toEqual(['item-reference']);
    expect(comparison.fixedPath.ids).toEqual([
      'item-position',
      'item-reference',
    ]);
  });
  it('refuses runs that point at items missing from the export', () => {
    expect(() =>
      buildBaselineContext({
        learnerId: 'learner-1',
        criterionScores: { TR: 6, CC: 5, LR: 6, GRA: 6 },
        run: { ...run, proposedIds: ['ghost-item'] },
        items,
      }),
    ).toThrow('ghost-item');
  });
});
