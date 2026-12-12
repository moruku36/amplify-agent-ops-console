export type Decider = 'self' | 'other' | 'unknown';
export type DecisionRequest = 'pending' | 'resolved' | 'not-requested' | 'unknown';
export type DecisionClassification = 'mine' | 'unconfirmed-decider' | 'unconfirmed-status' | 'excluded';
export type DecisionCoverage = 'fresh-complete' | 'stale' | 'failed' | 'partial' | 'disconnected' | 'unfetched';

export const DECISION_INBOX_DISCONNECTED_LABEL = '判定不可（未接続）' as const;

export function normalizeDecider(value: unknown): Decider {
  if (value === 'self' || value === 'other') {
    return value;
  }
  return 'unknown';
}

export function normalizeDecisionRequest(value: unknown): DecisionRequest {
  if (value === '判断不要') {
    return 'not-requested';
  }
  if (value === '判断待ち') {
    return 'pending';
  }
  if (value === '判断済み') {
    return 'resolved';
  }
  return 'unknown';
}

export function classifyDecision(decider: Decider, request: DecisionRequest): DecisionClassification {
  if (decider === 'other' || request === 'resolved' || request === 'not-requested') {
    return 'excluded';
  }
  if (decider === 'self' && request === 'pending') {
    return 'mine';
  }
  if (request === 'pending') {
    return 'unconfirmed-decider';
  }
  return 'unconfirmed-status';
}

export function classifyDecisionFields(
  decider: unknown,
  requestLabel: unknown,
): DecisionClassification {
  return classifyDecision(normalizeDecider(decider), normalizeDecisionRequest(requestLabel));
}

export function getExactDecisionCount(
  coverage: DecisionCoverage,
  classifications: readonly DecisionClassification[],
): number | null {
  if (coverage !== 'fresh-complete' || !Array.isArray(classifications)) {
    return null;
  }
  let count = 0;
  for (let i = 0; i < classifications.length; i += 1) {
    if (!(i in classifications)) {
      return null;
    }
    const classification = classifications[i];
    if (classification === 'mine') {
      count += 1;
    } else if (classification !== 'excluded') {
      return null;
    }
  }
  return count;
}

export function canReportZero(
  coverage: DecisionCoverage,
  classifications: readonly DecisionClassification[],
): boolean {
  return getExactDecisionCount(coverage, classifications) === 0;
}
