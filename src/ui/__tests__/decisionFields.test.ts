import { describe, expect, it } from 'vitest';
import {
  canReportZero,
  classifyDecision,
  classifyDecisionFields,
  getExactDecisionCount,
  normalizeDecider,
  normalizeDecisionRequest,
  type Decider,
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

describe('getExactDecisionCount and canReportZero', () => {
  type Evidence = Parameters<typeof getExactDecisionCount>[0];
  type Policy = Parameters<typeof getExactDecisionCount>[1];

  const basePolicy: Policy = {
    expectedScope: 'scope-a',
    expectedRevision: 'rev-1',
    referenceUtc: '2026-01-02T00:05:00.000Z',
    maxAgeMs: 300_000,
  };
  const positiveItems: Evidence['items'] = [
    { id: 'item-1', classification: 'mine' },
    { id: 'item-2', classification: 'excluded' },
    { id: 'item-3', classification: 'mine' },
  ];
  const baseEvidence: Evidence = {
    status: 'succeeded',
    coverage: 'complete',
    observedScope: 'scope-a',
    observedRevision: 'rev-1',
    observedAt: '2026-01-02T00:04:00.000Z',
    expectedTotal: 0,
    items: [],
  };
  const positiveEvidence: Evidence = { ...baseEvidence, expectedTotal: 3, items: positiveItems };

  function expectCount(evidence: unknown, policy: unknown, expected: number | null): void {
    const typedEvidence = evidence as Evidence;
    const typedPolicy = policy as Policy;
    expect(getExactDecisionCount(typedEvidence, typedPolicy)).toBe(expected);
    expect(canReportZero(typedEvidence, typedPolicy)).toBe(expected === 0);
  }

  it.each<readonly [string, Evidence, Policy, number]>([
    ['positive count with mine and excluded items', positiveEvidence, basePolicy, 2],
    ['empty complete evidence', baseEvidence, basePolicy, 0],
    ['excluded-only complete evidence', { ...baseEvidence, expectedTotal: 2, items: [
      { id: 'item-1', classification: 'excluded' },
      { id: 'item-2', classification: 'excluded' },
    ] }, basePolicy, 0],
    ['exact inclusive maxAgeMs boundary', { ...positiveEvidence, observedAt: '2026-01-02T00:00:00.000Z' }, basePolicy, 2],
    ['clock equality between observedAt and referenceUtc', { ...baseEvidence, observedAt: basePolicy.referenceUtc }, basePolicy, 0],
  ])('returns exact count for %s', (_name, evidence, policy, expected) => {
    expectCount(evidence, policy, expected);
  });

  const missingStatus = Object.fromEntries(Object.entries(baseEvidence).filter(([k]) => k !== 'status'));
  const missingMaxAge = Object.fromEntries(Object.entries(basePolicy).filter(([k]) => k !== 'maxAgeMs'));

  it.each<readonly [string, unknown, unknown]>([
    ['partial coverage on empty evidence', { ...baseEvidence, coverage: 'partial' }, basePolicy],
    ['partial coverage on positive evidence', { ...positiveEvidence, coverage: 'partial' }, basePolicy],
    ['unknown coverage on empty evidence', { ...baseEvidence, coverage: 'unknown' }, basePolicy],
    ['unknown coverage on positive evidence', { ...positiveEvidence, coverage: 'unknown' }, basePolicy],
    ['disconnected status', { ...baseEvidence, status: 'disconnected' }, basePolicy],
    ['failed status', { ...baseEvidence, status: 'failed' }, basePolicy],
    ['unfetched status', { ...baseEvidence, status: 'unfetched' }, basePolicy],
    ['unknown status', { ...baseEvidence, status: 'unknown' }, basePolicy],
    ['missing evidence', undefined, basePolicy],
    ['null evidence', null, basePolicy],
    ['missing required evidence field', missingStatus, basePolicy],
    ['inherited evidence properties', Object.create(baseEvidence), basePolicy],
    ['legacy raw string evidence', 'fresh-complete', basePolicy],
    ['raw array evidence', [], basePolicy],
    ['scope mismatch', { ...baseEvidence, observedScope: 'scope-b' }, basePolicy],
    ['untrimmed scope', { ...baseEvidence, observedScope: ' scope-a ' }, { ...basePolicy, expectedScope: ' scope-a ' }],
    ['revision mismatch', { ...baseEvidence, observedRevision: 'rev-2' }, basePolicy],
    ['blank revision', { ...baseEvidence, observedRevision: '' }, { ...basePolicy, expectedRevision: '' }],
    ['expectedTotal mismatch on empty', { ...baseEvidence, expectedTotal: 1 }, basePolicy],
    ['expectedTotal mismatch on positive', { ...positiveEvidence, expectedTotal: 2 }, basePolicy],
    ['negative expectedTotal', { ...baseEvidence, expectedTotal: -1 }, basePolicy],
    ['non-integer expectedTotal', { ...baseEvidence, expectedTotal: 1.5 }, basePolicy],
    ['unconfirmed-decider mixed with mine', { ...baseEvidence, expectedTotal: 2, items: [{ id: 'a', classification: 'mine' }, { id: 'b', classification: 'unconfirmed-decider' }] }, basePolicy],
    ['unconfirmed-status mixed with excluded', { ...baseEvidence, expectedTotal: 2, items: [{ id: 'a', classification: 'excluded' }, { id: 'b', classification: 'unconfirmed-status' }] }, basePolicy],
    ['unknown runtime classification', { ...baseEvidence, expectedTotal: 1, items: [{ id: 'a', classification: 'other-value' }] }, basePolicy],
    ['sparse items array', { ...baseEvidence, expectedTotal: 1, items: new Array<unknown>(1) }, basePolicy],
    ['non-array items', { ...baseEvidence, expectedTotal: 0, items: {} }, basePolicy],
    ['invalid item entry', { ...baseEvidence, expectedTotal: 1, items: [null] }, basePolicy],
    ['inherited item properties', { ...baseEvidence, expectedTotal: 1, items: [Object.create({ id: 'item-1', classification: 'mine' })] }, basePolicy],
    ['duplicate item IDs', { ...baseEvidence, expectedTotal: 2, items: [{ id: 'dup', classification: 'mine' }, { id: 'dup', classification: 'excluded' }] }, basePolicy],
    ['missing item ID', { ...baseEvidence, expectedTotal: 1, items: [{ classification: 'mine' }] }, basePolicy],
    ['blank item ID', { ...baseEvidence, expectedTotal: 1, items: [{ id: '   ', classification: 'mine' }] }, basePolicy],
    ['untrimmed item ID', { ...baseEvidence, expectedTotal: 1, items: [{ id: ' item-1', classification: 'mine' }] }, basePolicy],
    ['missing policy', baseEvidence, undefined],
    ['null policy', baseEvidence, null],
    ['missing policy field', baseEvidence, missingMaxAge],
    ['inherited policy properties', baseEvidence, Object.create(basePolicy)],
    ['zero maxAgeMs', baseEvidence, { ...basePolicy, maxAgeMs: 0 }],
    ['negative maxAgeMs', baseEvidence, { ...basePolicy, maxAgeMs: -1 }],
    ['non-integer maxAgeMs', baseEvidence, { ...basePolicy, maxAgeMs: 1.5 }],
    ['unsafe integer maxAgeMs', baseEvidence, { ...basePolicy, maxAgeMs: Number.MAX_SAFE_INTEGER + 1 }],
    ['malformed observedAt UTC', { ...baseEvidence, observedAt: '2026-01-02T00:04:00+09:00' }, basePolicy],
    ['malformed referenceUtc', baseEvidence, { ...basePolicy, referenceUtc: 'not-a-timestamp' }],
    ['invalid observedAt calendar date', { ...baseEvidence, observedAt: '2026-02-30T00:04:00.000Z' }, basePolicy],
    ['invalid referenceUtc calendar date', baseEvidence, { ...basePolicy, referenceUtc: '2026-02-30T00:05:00.000Z' }],
    ['future observedAt by 1ms', { ...baseEvidence, observedAt: '2026-01-02T00:05:00.001Z' }, basePolicy],
    ['stale observedAt by 1ms', { ...baseEvidence, observedAt: '2026-01-01T23:59:59.999Z' }, basePolicy],
  ])('returns null and false for %s', (_name, evidence, policy) => {
    expectCount(evidence, policy, null);
  });
});
