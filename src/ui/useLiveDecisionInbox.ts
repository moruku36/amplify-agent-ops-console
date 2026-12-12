import { useEffect, useState } from 'react';
import { evaluateDecisionInbox, type DecisionInboxInput } from './decisionInbox';

const MAX_TIMEOUT_MS = 2_147_483_647;
const MAX_ISO_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

interface Receipt {
  readonly scope: string; readonly revision: string;
  readonly observedAt: string; readonly referenceUtc: string;
  readonly observedMs: number; readonly referenceMs: number;
  readonly receivedAtMs: number; readonly maxAgeMs: number;
  readonly expiredUtc: string | null;
}

const makeReceipt = (i: DecisionInboxInput, receivedAtMs: number): Receipt => ({
  scope: i.evidence.observedScope, revision: i.evidence.observedRevision,
  observedAt: i.evidence.observedAt, referenceUtc: i.policy.referenceUtc,
  observedMs: Date.parse(i.evidence.observedAt), referenceMs: Date.parse(i.policy.referenceUtc),
  receivedAtMs, maxAgeMs: i.policy.maxAgeMs, expiredUtc: null,
});

const sameReceipt = (r: Receipt | null, i: DecisionInboxInput): r is Receipt =>
  r !== null && r.scope === i.evidence.observedScope && r.revision === i.evidence.observedRevision &&
  r.observedAt === i.evidence.observedAt && r.referenceUtc === i.policy.referenceUtc;

// Derive expired referenceUtc from caller's reference + real elapsed ms; clamp huge jumps safely.
function deriveExpiredUtc(r: Receipt, maxAgeMs: number, elapsedMs: number): string {
  const effectiveRefMs = r.referenceMs + elapsedMs;
  if (effectiveRefMs <= MAX_ISO_MS) return new Date(effectiveRefMs).toISOString();
  return MAX_ISO_MS - r.observedMs > maxAgeMs ? new Date(MAX_ISO_MS).toISOString() : '';
}

type InboxKind = ReturnType<typeof evaluateDecisionInbox>['kind'];
type Evidence = DecisionInboxInput['evidence'];
type ItemTuple = readonly [string, Evidence['items'][number]['classification']];

interface ObservationWatermark {
  readonly scope: string; readonly revision: string;
  readonly observedAt: string; readonly observedMs: number;
  readonly items: readonly ItemTuple[]; readonly rejected: boolean;
}

const isComplete = (k: InboxKind): boolean => k === 'exact' || k === 'unconfirmed' || k === 'stale';

const makeWatermark = (e: Evidence, observedMs: number): ObservationWatermark => ({
  scope: e.observedScope, revision: e.observedRevision,
  observedAt: e.observedAt, observedMs,
  items: e.items.map(({ id, classification }): ItemTuple => [id, classification]),
  rejected: false,
});

const samePayload = (w: ObservationWatermark, e: Evidence): boolean =>
  w.observedAt === e.observedAt && w.items.length === e.items.length &&
  w.items.every(([id, cls], i) => e.items[i]?.id === id && e.items[i]?.classification === cls);

// Latch rejected until a strictly later different revision so replayed snapshots cannot
// reset freshness or mask same-revision / equal-timestamp ambiguity.
function useObservationGuard(input: DecisionInboxInput | undefined, kind: InboxKind): boolean {
  const ev = input !== undefined && isComplete(kind) ? input.evidence : null;
  const observedMs = ev ? Date.parse(ev.observedAt) : 0;
  const [wm, setWm] = useState<ObservationWatermark | null>(() => (ev ? makeWatermark(ev, observedMs) : null));

  if (input === undefined || kind === 'disconnected') {
    if (wm !== null) setWm(null);
    return false;
  }
  if (!ev) return false;
  if (wm === null || wm.scope !== ev.observedScope) {
    setWm(makeWatermark(ev, observedMs));
    return false;
  }
  if (ev.observedRevision !== wm.revision) {
    if (observedMs > wm.observedMs) {
      setWm(makeWatermark(ev, observedMs));
      return false;
    }
    if (!wm.rejected) setWm({ ...wm, rejected: true });
    return true;
  }
  if (!wm.rejected && samePayload(wm, ev)) return false;

  const nextMs = Math.max(wm.observedMs, observedMs);
  if (!wm.rejected || nextMs !== wm.observedMs) setWm({ ...wm, observedMs: nextMs, rejected: true });
  return true;
}

// Anchor freshness to caller's referenceUtc at receipt + elapsed Date.now() (including sleep).
// maxAgeMs is inclusive, so expiration triggers on the first stale millisecond (ttlMs + 1).
export function useLiveDecisionInbox(rawInput?: DecisionInboxInput): DecisionInboxInput | undefined {
  const state = evaluateDecisionInbox(rawInput);
  const rejected = useObservationGuard(rawInput, state.kind);
  const input: DecisionInboxInput | undefined =
    rejected && rawInput ? { ...rawInput, evidence: { ...rawInput.evidence, status: 'unknown' } } : rawInput;
  const live = !rejected && input !== undefined && (state.kind === 'exact' || state.kind === 'unconfirmed') ? input : null;
  const now = live ? Date.now() : 0;
  const [receipt, setReceipt] = useState<Receipt | null>(() => (live ? makeReceipt(live, now) : null));
  let current = receipt;
  if (!live) {
    if (receipt !== null) setReceipt(null);
    current = null;
  } else if (!sameReceipt(receipt, live)) {
    current = makeReceipt(live, now);
    setReceipt(current);
  } else if (receipt.expiredUtc === null || receipt.maxAgeMs !== live.policy.maxAgeMs) {
    const elapsedMs = Math.max(0, now - receipt.receivedAtMs);
    const expiredUtc = elapsedMs > live.policy.maxAgeMs - (receipt.referenceMs - receipt.observedMs)
      ? deriveExpiredUtc(receipt, live.policy.maxAgeMs, elapsedMs)
      : null;
    if (receipt.maxAgeMs !== live.policy.maxAgeMs || expiredUtc !== null) {
      current = { ...receipt, maxAgeMs: live.policy.maxAgeMs, expiredUtc };
      setReceipt(current);
    }
  }

  const active = live && current && current.expiredUtc === null ? current : null;
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    const ttlMs = active.maxAgeMs - (active.referenceMs - active.observedMs);
    const sync = () => {
      if (cancelled) return;
      clearTimeout(timerId);
      const elapsedMs = Math.max(0, Date.now() - active.receivedAtMs);
      if (elapsedMs > ttlMs) {
        const expiredUtc = deriveExpiredUtc(active, active.maxAgeMs, elapsedMs);
        setReceipt((cur) => (cur === active ? { ...cur, expiredUtc } : cur));
        return;
      }
      timerId = setTimeout(sync, Math.min(MAX_TIMEOUT_MS, ttlMs - elapsedMs + 1));
    };
    const events: readonly [EventTarget, string][] = [[document, 'visibilitychange'], [window, 'pageshow'], [window, 'focus']];
    sync();
    events.forEach(([target, name]) => target.addEventListener(name, sync));
    return () => {
      cancelled = true;
      clearTimeout(timerId);
      events.forEach(([target, name]) => target.removeEventListener(name, sync));
    };
  }, [active]);

  if (!live || current === null || current.expiredUtc === null) return input;
  return { ...live, policy: { ...live.policy, referenceUtc: current.expiredUtc } };
}
