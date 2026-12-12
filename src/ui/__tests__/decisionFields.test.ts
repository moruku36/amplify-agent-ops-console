import { describe, expect, it } from 'vitest';
import {
  canReportZero,
  classifyDecision,
  classifyDecisionFields,
  getExactDecisionCount,
  normalizeDecider,
  normalizeDecisionRequest,
  type Decider,
  type DecisionClassification,
  type DecisionCoverage,
  type DecisionRequest,
} from '../decisionInbox';

describe('normalizeDecisionRequest', () => {
  it('maps exact status labels', () => {
    expect(normalizeDecisionRequest('判断不要')).toBe('not-requested');
    expect(normalizeDecisionRequest('判断待ち')).toBe('pending');
    expect(normalizeDecisionRequest('判断済み')).toBe('resolved');
  });

  it('returns unknown for blank, missing, arbitrary, or non-string values', () => {
    const unknownInputs: readonly unknown[] = [
      '',
      ' ',
      ' 判断待ち ',
      'pending',
      'resolved',
      'not-requested',
      '判断中',
      null,
      undefined,
      0,
      1,
      true,
      false,
      Number.NaN,
    ];
    for (const input of unknownInputs) {
      expect(normalizeDecisionRequest(input)).toBe('unknown');
    }
  });
});

describe('normalizeDecider', () => {
  it('recognizes only explicit self and other semantic values', () => {
    expect(normalizeDecider('self')).toBe('self');
    expect(normalizeDecider('other')).toBe('other');
  });

  it('returns unknown for missing, arbitrary, worker-like, or non-string values', () => {
    const unknownInputs: readonly unknown[] = [
      'unknown',
      '',
      ' self ',
      'SELF',
      'OTHER',
      'worker',
      null,
      undefined,
      0,
      true,
      false,
    ];
    for (const input of unknownInputs) {
      expect(normalizeDecider(input)).toBe('unknown');
    }
  });
});

describe('classifyDecisionFields', () => {
  it('normalizes two scalar inputs before delegating to classifyDecision', () => {
    expect(classifyDecisionFields('self', '判断待ち')).toBe('mine');
    expect(classifyDecisionFields('self', '判断済み')).toBe('excluded');
    expect(classifyDecisionFields('self', '判断不要')).toBe('excluded');
    expect(classifyDecisionFields('other', '判断待ち')).toBe('excluded');
    expect(classifyDecisionFields('other', '')).toBe('excluded');
    expect(classifyDecisionFields('other', undefined)).toBe('excluded');
    expect(classifyDecisionFields('other', 123)).toBe('excluded');
    expect(classifyDecisionFields(undefined, '判断待ち')).toBe('unconfirmed-decider');
    expect(classifyDecisionFields('worker', '判断待ち')).toBe('unconfirmed-decider');
    expect(classifyDecisionFields('self', '')).toBe('unconfirmed-status');
    expect(classifyDecisionFields('self', undefined)).toBe('unconfirmed-status');
    expect(classifyDecisionFields(null, null)).toBe('unconfirmed-status');
    expect(classifyDecisionFields(1, true)).toBe('unconfirmed-status');
  });
});

describe('classifyDecision defensive fallback', () => {
  it('never falls back to mine for invalid runtime inputs', () => {
    const invalidDecider = 'invalid' as unknown as Decider;
    const invalidRequest = 'invalid' as unknown as DecisionRequest;

    expect(classifyDecision(invalidDecider, 'pending')).toBe('unconfirmed-decider');
    expect(classifyDecision('self', invalidRequest)).toBe('unconfirmed-status');
    expect(classifyDecision(invalidDecider, invalidRequest)).toBe('unconfirmed-status');
    expect(classifyDecision('other', invalidRequest)).toBe('excluded');
    expect(classifyDecision(invalidDecider, 'resolved')).toBe('excluded');
    expect(classifyDecision(invalidDecider, 'not-requested')).toBe('excluded');
  });
});

describe('getExactDecisionCount and canReportZero shared rule', () => {
  it('reports exact mine count only when fresh-complete and all classifications are determined', () => {
    expect(getExactDecisionCount('fresh-complete', [])).toBe(0);
    expect(getExactDecisionCount('fresh-complete', ['excluded', 'excluded'])).toBe(0);
    expect(getExactDecisionCount('fresh-complete', ['mine'])).toBe(1);
    expect(getExactDecisionCount('fresh-complete', ['mine', 'excluded', 'mine'])).toBe(2);
  });

  it('returns null when any classification is unconfirmed', () => {
    expect(getExactDecisionCount('fresh-complete', ['unconfirmed-decider'])).toBeNull();
    expect(getExactDecisionCount('fresh-complete', ['unconfirmed-status'])).toBeNull();
    expect(getExactDecisionCount('fresh-complete', ['mine', 'unconfirmed-decider'])).toBeNull();
    expect(getExactDecisionCount('fresh-complete', ['excluded', 'unconfirmed-status'])).toBeNull();
  });

  it('returns null for all non-fresh-complete coverages', () => {
    const nonFreshCoverages: readonly DecisionCoverage[] = [
      'stale',
      'failed',
      'partial',
      'disconnected',
      'unfetched',
    ];
    for (const coverage of nonFreshCoverages) {
      expect(getExactDecisionCount(coverage, [])).toBeNull();
      expect(getExactDecisionCount(coverage, ['excluded'])).toBeNull();
      expect(getExactDecisionCount(coverage, ['mine'])).toBeNull();
    }
  });

  it('rejects sparse arrays and missing or invalid entries for both exact count and zero reporting', () => {
    const sparseOnly = new Array<DecisionClassification>(2);
    const sparseWithExcluded: DecisionClassification[] = [];
    sparseWithExcluded[1] = 'excluded';

    const invalidCases: readonly (readonly DecisionClassification[])[] = [
      sparseOnly,
      sparseWithExcluded,
      [undefined as unknown as DecisionClassification],
      [null as unknown as DecisionClassification],
      ['excluded', 'invalid' as unknown as DecisionClassification],
      null as unknown as DecisionClassification[],
    ];

    for (const classifications of invalidCases) {
      expect(getExactDecisionCount('fresh-complete', classifications)).toBeNull();
      expect(canReportZero('fresh-complete', classifications)).toBe(false);
    }
  });
});
