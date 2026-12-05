import { describe, expect, it } from 'vitest';
import {
  BAND_BINS,
  opportunityGroupFor,
  overallFromCriteria,
  screenRow,
  selectSplits,
  type RawWriting9Row,
} from './public-dataset.js';
import { validateDataset } from './writing-evaluation.js';

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
function raw(
  id: string,
  question: string,
  overall: number,
  criteria: [number, number, number, number] = [
    overall,
    overall,
    overall,
    overall,
  ],
): RawWriting9Row {
  return {
    essay_id: id,
    topic: 'Education',
    question,
    essay_text: `${words(120)}\n\n${words(130)}`,
    overall_band: overall,
    task_achievement_band: criteria[0],
    coherence_cohesion_band: criteria[1],
    lexical_resource_band: criteria[2],
    grammatical_range_band: criteria[3],
  };
}

describe('public dataset preparation (B2)', () => {
  it('rounds the overall band like the backend validator', () => {
    expect(overallFromCriteria([6, 6, 6, 7])).toBe(6.5); // 6.25 rounds up
    expect(overallFromCriteria([6, 7, 7, 7])).toBe(7); // 6.75 rounds up
    expect(overallFromCriteria([6, 6, 6, 6.5])).toBe(6); // 6.125
  });
  it('groups questions regardless of case and spacing', () => {
    expect(opportunityGroupFor('Some  people think X.')).toBe(
      opportunityGroupFor(' some people think x. '),
    );
  });
  it('excludes malformed, inconsistent and out-of-range essays with a reason', () => {
    expect(screenRow(raw('a', 'Q1', 6)).ok).toBe(true);
    expect(screenRow({ essay_id: 'x' })).toEqual({
      ok: false,
      reason: 'MALFORMED',
    });
    expect(screenRow({ ...raw('b', 'Q1', 6), overall_band: 6.2 })).toEqual({
      ok: false,
      reason: 'INVALID_BAND',
    });
    expect(screenRow(raw('c', 'Q1', 0, [5, 5, 5, 5]))).toEqual({
      ok: false,
      reason: 'OVERALL_INCONSISTENT_WITH_CRITERIA',
    });
    expect(screenRow({ ...raw('d', 'Q1', 6), essay_text: words(80) })).toEqual({
      ok: false,
      reason: 'LENGTH_OUT_OF_RANGE',
    });
  });
  it('builds stratified, leakage-free splits the evaluation loader accepts', () => {
    const bands = [4, 5, 6, 7, 8];
    const rows = Array.from({ length: 40 }, (_, i) =>
      raw(`e${i}`, `Question ${i % 20}`, bands[i % bands.length]),
    );
    const selected = selectSplits(rows, {
      holdoutPerBin: 2,
      devPerBin: 1,
      seed: 'test-seed',
    });
    const holdout = selected.filter((r) => r.split === 'holdout');
    const dev = selected.filter((r) => r.split === 'dev');
    expect(holdout).toHaveLength(2 * BAND_BINS.length);
    expect(dev).toHaveLength(BAND_BINS.length);
    expect(new Set(selected.map((r) => r.opportunityGroup)).size).toBe(
      selected.length,
    );
    expect(validateDataset(selected)).toHaveLength(selected.length);
    expect(
      selectSplits(rows, { holdoutPerBin: 2, devPerBin: 1, seed: 'test-seed' }),
    ).toEqual(selected);
  });
  it('fails loudly instead of returning a smaller split', () => {
    expect(() =>
      selectSplits([raw('only', 'Q', 6)], {
        holdoutPerBin: 1,
        devPerBin: 1,
        seed: 's',
      }),
    ).toThrow('Not enough eligible questions');
  });
});
