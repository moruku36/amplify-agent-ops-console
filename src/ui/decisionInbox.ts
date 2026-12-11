export type Decider = 'self' | 'other' | 'unknown';
export type DecisionRequest = 'pending' | 'resolved' | 'not-requested' | 'unknown';
export type DecisionClassification = 'mine' | 'unconfirmed-decider' | 'unconfirmed-status' | 'excluded';
export type DecisionCoverage = 'fresh-complete' | 'stale' | 'failed' | 'partial' | 'disconnected' | 'unfetched';

export const DECISION_INBOX_DISCONNECTED_LABEL = '判定不可（未接続）' as const;

export function classifyDecision(decider: Decider, request: DecisionRequest): DecisionClassification {
  if (decider === 'other' || request === 'resolved' || request === 'not-requested') {
    return 'excluded';
  }
  if (request === 'unknown') {
    return 'unconfirmed-status';
  }
  if (request === 'pending' && decider === 'unknown') {
    return 'unconfirmed-decider';
  }
  return 'mine';
}

export function canReportZero(
  coverage: DecisionCoverage,
  classifications: readonly DecisionClassification[],
): boolean {
  return coverage === 'fresh-complete' && classifications.every((c) => c === 'excluded');
}
