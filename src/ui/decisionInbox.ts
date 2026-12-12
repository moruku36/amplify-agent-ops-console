import { isUtcTimestamp } from '../shared/schema';

export type Decider = 'self' | 'other' | 'unknown';
export type DecisionRequest = 'pending' | 'resolved' | 'not-requested' | 'unknown';
export type DecisionClassification = 'mine' | 'unconfirmed-decider' | 'unconfirmed-status' | 'excluded';
export type DecisionObservationStatus = 'succeeded' | 'failed' | 'disconnected' | 'unfetched' | 'unknown';
export type DecisionObservationCoverage = 'complete' | 'partial' | 'unknown';

export interface DecisionObservationItem {
  readonly id: string;
  readonly classification: DecisionClassification;
}

export interface DecisionObservationEvidence {
  readonly status: DecisionObservationStatus;
  readonly coverage: DecisionObservationCoverage;
  readonly observedScope: string;
  readonly observedRevision: string;
  readonly observedAt: string;
  readonly expectedTotal: number;
  readonly items: readonly DecisionObservationItem[];
}

export interface DecisionCountPolicy {
  readonly expectedScope: string;
  readonly expectedRevision: string;
  readonly referenceUtc: string;
  readonly maxAgeMs: number;
}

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

const EVIDENCE_KEYS = [
  'status', 'coverage', 'observedScope', 'observedRevision', 'observedAt', 'expectedTotal', 'items',
] as const;
const POLICY_KEYS = ['expectedScope', 'expectedRevision', 'referenceUtc', 'maxAgeMs'] as const;
const ITEM_KEYS = ['id', 'classification'] as const;

function hasOwnRecord<T extends object>(value: T | undefined, keys: readonly (keyof T)[]): value is T {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && keys.every((key) => Object.hasOwn(value, key));
}

function isNonBlankId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

export function getExactDecisionCount(
  evidence: DecisionObservationEvidence,
  policy: DecisionCountPolicy,
): number | null {
  if (
    !hasOwnRecord(evidence, EVIDENCE_KEYS) ||
    !hasOwnRecord(policy, POLICY_KEYS) ||
    evidence.status !== 'succeeded' ||
    evidence.coverage !== 'complete' ||
    !isNonBlankId(evidence.observedScope) ||
    evidence.observedScope !== policy.expectedScope ||
    !isNonBlankId(evidence.observedRevision) ||
    evidence.observedRevision !== policy.expectedRevision ||
    !isUtcTimestamp(evidence.observedAt) ||
    !isUtcTimestamp(policy.referenceUtc) ||
    !Number.isSafeInteger(policy.maxAgeMs) ||
    policy.maxAgeMs <= 0 ||
    !Number.isSafeInteger(evidence.expectedTotal) ||
    evidence.expectedTotal < 0 ||
    !Array.isArray(evidence.items) ||
    evidence.items.length !== evidence.expectedTotal
  ) {
    return null;
  }

  const ageMs = Date.parse(policy.referenceUtc) - Date.parse(evidence.observedAt);
  if (ageMs < 0 || ageMs > policy.maxAgeMs) return null;

  const seenIds = new Set<string>();
  let count = 0;
  for (let i = 0; i < evidence.items.length; i += 1) {
    if (!Object.hasOwn(evidence.items, i)) return null;
    const item = evidence.items[i];
    if (!hasOwnRecord(item, ITEM_KEYS) || !isNonBlankId(item.id) || seenIds.has(item.id)) {
      return null;
    }
    seenIds.add(item.id);
    if (item.classification === 'mine') count += 1;
    else if (item.classification !== 'excluded') return null;
  }
  return count;
}

export function canReportZero(
  evidence: DecisionObservationEvidence,
  policy: DecisionCountPolicy,
): boolean {
  return getExactDecisionCount(evidence, policy) === 0;
}
