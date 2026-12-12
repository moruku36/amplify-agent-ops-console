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

export interface DecisionInboxInput {
  readonly evidence: DecisionObservationEvidence;
  readonly policy: DecisionCountPolicy;
}

export type DecisionInboxState =
  | { readonly kind: 'disconnected' | 'unfetched' | 'failed' | 'partial' | 'unknown' }
  | { readonly kind: 'stale'; readonly observedAt: string }
  | {
      readonly kind: 'unconfirmed';
      readonly confirmedMine: number;
      readonly unconfirmedDecider: number;
      readonly unconfirmedStatus: number;
    }
  | { readonly kind: 'exact'; readonly count: number };

const INPUT_KEYS = ['evidence', 'policy'] as const;

export function evaluateDecisionInbox(input?: DecisionInboxInput): DecisionInboxState {
  if (input === undefined) return { kind: 'disconnected' };
  if (
    !hasOwnRecord(input, INPUT_KEYS) ||
    !hasOwnRecord(input.evidence, EVIDENCE_KEYS) ||
    !hasOwnRecord(input.policy, POLICY_KEYS)
  ) {
    return { kind: 'unknown' };
  }

  const { evidence, policy } = input;
  if (
    evidence.status === 'disconnected' ||
    evidence.status === 'unfetched' ||
    evidence.status === 'failed'
  ) {
    return { kind: evidence.status };
  }
  if (evidence.status !== 'succeeded') return { kind: 'unknown' };
  if (evidence.coverage === 'partial') return { kind: 'partial' };
  if (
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
    return { kind: 'unknown' };
  }

  const ageMs = Date.parse(policy.referenceUtc) - Date.parse(evidence.observedAt);
  if (!Number.isFinite(ageMs) || ageMs < 0) return { kind: 'unknown' };

  const seenIds = new Set<string>();
  let confirmedMine = 0;
  let unconfirmedDecider = 0;
  let unconfirmedStatus = 0;
  for (let i = 0; i < evidence.items.length; i += 1) {
    if (!Object.hasOwn(evidence.items, i)) return { kind: 'unknown' };
    const item = evidence.items[i];
    if (!hasOwnRecord(item, ITEM_KEYS) || !isNonBlankId(item.id) || seenIds.has(item.id)) {
      return { kind: 'unknown' };
    }
    seenIds.add(item.id);
    if (item.classification === 'mine') confirmedMine += 1;
    else if (item.classification === 'unconfirmed-decider') unconfirmedDecider += 1;
    else if (item.classification === 'unconfirmed-status') unconfirmedStatus += 1;
    else if (item.classification !== 'excluded') return { kind: 'unknown' };
  }

  if (ageMs > policy.maxAgeMs) return { kind: 'stale', observedAt: evidence.observedAt };
  if (unconfirmedDecider > 0 || unconfirmedStatus > 0) {
    return { kind: 'unconfirmed', confirmedMine, unconfirmedDecider, unconfirmedStatus };
  }
  return { kind: 'exact', count: confirmedMine };
}

export function getExactDecisionCount(
  evidence: DecisionObservationEvidence,
  policy: DecisionCountPolicy,
): number | null {
  const state = evaluateDecisionInbox({ evidence, policy });
  return state.kind === 'exact' ? state.count : null;
}

export function canReportZero(
  evidence: DecisionObservationEvidence,
  policy: DecisionCountPolicy,
): boolean {
  return getExactDecisionCount(evidence, policy) === 0;
}

const RAW_ITEM_KEYS: readonly string[] = ['id'];

const unavailableInput = (): DecisionInboxInput => ({
  evidence: {
    status: 'unknown', coverage: 'unknown', observedScope: '', observedRevision: '',
    observedAt: '', expectedTotal: -1, items: [],
  },
  policy: { expectedScope: '', expectedRevision: '', referenceUtc: '', maxAgeMs: 0 },
});

function isOwnRecord(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && keys.every((key) => Object.hasOwn(value, key));
}

const isStatus = (v: unknown): v is DecisionObservationStatus =>
  v === 'succeeded' || v === 'failed' || v === 'disconnected'
  || v === 'unfetched' || v === 'unknown';

const isCoverage = (v: unknown): v is DecisionObservationCoverage =>
  v === 'complete' || v === 'partial' || v === 'unknown';

/**
 * Structurally converts an unvalidated app-side snapshot ({ evidence, policy } with
 * { id, decider?, requestLabel? } items; optional fields are not required) to DecisionInboxInput.
 * Requires own keys (including optional fields), ignores extra/classification fields, returns
 * an unknown-status fallback on structural errors, and leaves semantic validation to App/evaluateDecisionInbox.
 */
export function toDecisionInboxInput(snapshot: unknown): DecisionInboxInput {
  if (!isOwnRecord(snapshot, INPUT_KEYS)) return unavailableInput();
  const { evidence: rawEvidence, policy: rawPolicy } = snapshot;
  if (!isOwnRecord(rawEvidence, EVIDENCE_KEYS) || !isOwnRecord(rawPolicy, POLICY_KEYS)) {
    return unavailableInput();
  }

  const {
    status, coverage, observedScope, observedRevision, observedAt, expectedTotal,
    items: rawItems,
  } = rawEvidence;
  const { expectedScope, expectedRevision, referenceUtc, maxAgeMs } = rawPolicy;

  if (
    !isStatus(status) || !isCoverage(coverage)
    || typeof observedScope !== 'string' || typeof observedRevision !== 'string'
    || typeof observedAt !== 'string' || typeof expectedTotal !== 'number'
    || !Array.isArray(rawItems)
    || typeof expectedScope !== 'string' || typeof expectedRevision !== 'string'
    || typeof referenceUtc !== 'string' || typeof maxAgeMs !== 'number'
  ) {
    return unavailableInput();
  }

  const items: DecisionObservationItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    if (!Object.hasOwn(rawItems, i)) return unavailableInput();
    const row: unknown = rawItems[i];
    if (!isOwnRecord(row, RAW_ITEM_KEYS)) return unavailableInput();
    const id = row['id'];
    if (typeof id !== 'string') return unavailableInput();
    items.push({
      id,
      classification: classifyDecisionFields(
        Object.hasOwn(row, 'decider') ? row['decider'] : undefined,
        Object.hasOwn(row, 'requestLabel') ? row['requestLabel'] : undefined,
      ),
    });
  }

  return {
    evidence: {
      status, coverage, observedScope, observedRevision, observedAt, expectedTotal, items,
    },
    policy: { expectedScope, expectedRevision, referenceUtc, maxAgeMs },
  };
}
