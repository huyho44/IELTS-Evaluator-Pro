import { describe, expect, it } from 'vitest';
import { formatRecommendationReason } from './profile.js';

describe('formatRecommendationReason', () => {
  it('describes diagnostic state when strength is null', () => {
    expect(formatRecommendationReason('Skimming', null, 0)).toBe(
      'Build evidence for Skimming; proficiency is not yet established.',
    );
  });

  it('uses singular opportunity when evidenceCount is 1', () => {
    expect(formatRecommendationReason('Skimming', 0.5, 1)).toBe(
      'Practise Skimming based on 1 accepted learning opportunity.',
    );
  });

  it('uses plural opportunities when evidenceCount is 2', () => {
    expect(formatRecommendationReason('Skimming', 0.5, 2)).toBe(
      'Practise Skimming based on 2 accepted learning opportunities.',
    );
  });

  it('uses plural opportunities when evidenceCount is 0 with non-null strength', () => {
    expect(formatRecommendationReason('Skimming', 0, 0)).toBe(
      'Practise Skimming based on 0 accepted learning opportunities.',
    );
  });
});
