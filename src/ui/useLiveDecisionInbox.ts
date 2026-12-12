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

// Anchor freshness to caller's referenceUtc at receipt + elapsed Date.now() (including sleep).
// maxAgeMs is inclusive, so expiration triggers on the first stale millisecond (ttlMs + 1).
export function useLiveDecisionInbox(input?: DecisionInboxInput): DecisionInboxInput | undefined {
  const state = evaluateDecisionInbox(input);
  const live = input !== undefined && (state.kind === 'exact' || state.kind === 'unconfirmed') ? input : null;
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
