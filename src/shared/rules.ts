import { isComparableQuotaSample, parseSnapshot } from "./schema.ts";
import type {
  Quota, ReadMark, Snapshot, SnapshotError, Source, SourceRefAllowlist, SourceSnapshot, TaskState,
} from "./schema.ts";

export type ImportDecision =
  | { outcome: "accept"; snapshot: Snapshot }
  | { outcome: "invalid"; snapshot: SourceSnapshot | undefined; error: SnapshotError }
  | { outcome: "source-mismatch" | "duplicate" | "revision-conflict" | "stale"; snapshot: SourceSnapshot | undefined };

// JSON object property order is immaterial. Array order and value spellings are preserved.
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) => {
    if (typeof part !== "object" || part === null || Array.isArray(part)) return part;
    const record = part as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

export function decideImport(
  input: unknown,
  { source, current, allowlist }: { source: Source; current?: SourceSnapshot; allowlist?: SourceRefAllowlist },
): ImportDecision {
  const parsed = parseSnapshot(input, allowlist);
  if (!parsed.ok) return { outcome: "invalid", snapshot: current, error: parsed.error };
  const next = parsed.snapshot;
  if (next.source !== source || (current && current.source !== source)) {
    return { outcome: "source-mismatch", snapshot: current };
  }
  if (current?.revision === next.revision) {
    const same = current.observedAt === next.observedAt && canonicalJson(current.items) === canonicalJson(next.items);
    return { outcome: same ? "duplicate" : "revision-conflict", snapshot: current };
  }
  if (current && Date.parse(next.observedAt) < Date.parse(current.observedAt)) {
    return { outcome: "stale", snapshot: current };
  }
  return { outcome: "accept", snapshot: next };
}

const HOUR_MS = 3_600_000;
type Attempt = "idle" | "loading" | "failed";

export type SourceAvailability = Readonly<{
  data: "unknown" | "empty" | "present";
  freshness: "unknown" | "fresh" | "stale";
  attempt: Attempt;
  observedAt: string | null;
  importedAt: string | null;
}>;

export function sourceAvailability(
  snapshot: SourceSnapshot | undefined,
  attempt: Attempt,
  now: number,
  daytimeElapsed?: (from: number, to: number) => number,
): SourceAvailability {
  if (!snapshot) return { data: "unknown", freshness: "unknown", attempt, observedAt: null, importedAt: null };

  const observed = Date.parse(snapshot.observedAt);
  const lounge = snapshot.source === "lounge";
  const elapsed = lounge ? daytimeElapsed?.(observed, now) : now - observed;
  const threshold = (lounge ? 8 : 36) * HOUR_MS;
  return {
    data: snapshot.items.length === 0 ? "empty" : "present",
    freshness: elapsed === undefined || !Number.isFinite(elapsed) ? "unknown" : elapsed > threshold ? "stale" : "fresh",
    attempt,
    observedAt: snapshot.observedAt,
    importedAt: snapshot.importedAt,
  };
}

export type QuotaThreshold = Readonly<{ kind: "ratio" | "absolute"; value: number }>;

// Compare the normalized numbers' decimal spellings without rounding at the threshold.
function decimalParts(value: number): [coefficient: bigint, exponent: number] {
  const [mantissa, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return [BigInt(whole + fraction), Number(exponent) - fraction.length];
}

function atMostRatio(remaining: number, limit: number, ratio: number): boolean {
  const [balance, balanceExponent] = decimalParts(remaining);
  const [cap, capExponent] = decimalParts(limit);
  const [factor, factorExponent] = decimalParts(ratio);
  const delta = balanceExponent - capExponent - factorExponent;
  return delta >= 0
    ? balance * 10n ** BigInt(delta) <= cap * factor
    : balance <= cap * factor * 10n ** BigInt(-delta);
}

// A caller can supply the configured threshold for this service and window.
export function classifyQuotaBalance(
  remaining: number | null,
  limit?: number,
  threshold?: QuotaThreshold,
): "unknown" | "unconfigured" | "low" | "not-low" {
  if (remaining === null || !Number.isFinite(remaining)) return "unknown";
  if (threshold?.kind === "absolute" && Number.isFinite(threshold.value)) {
    return remaining <= threshold.value ? "low" : "not-low";
  }
  const ratio = threshold?.value ?? 0.2;
  if (threshold?.kind === "absolute" || !Number.isFinite(ratio) || ratio < 0 || ratio > 1 ||
      limit === undefined || !Number.isFinite(limit) || limit <= 0) return "unconfigured";
  return atMostRatio(remaining, limit, ratio) ? "low" : "not-low";
}

export function depletionPerHour(
  previous: number | null,
  current: number | null,
  from: number,
  to: number,
): number | null {
  const elapsed = to - from;
  if (previous === null || current === null || !Number.isFinite(elapsed) || elapsed <= 0) return null;
  const rate = (previous - current) / (elapsed / HOUR_MS);
  return Number.isFinite(rate) ? rate : null;
}

export function quotaUsagePace(quota: Quota): number | null {
  const previous = quota.previous;
  return previous && isComparableQuotaSample(quota, previous)
    ? depletionPerHour(previous.remaining, quota.remaining, Date.parse(previous.observedAt), Date.parse(quota.observedAt))
    : null;
}

export const alertPriority = { overdueReview: 0, review: 1, lowQuota: 2, unreadStatus: 3 } as const;
type AlertPriority = (typeof alertPriority)[keyof typeof alertPriority];
type AlertKey = readonly [priority: AlertPriority, timestamp: string, id: string];

export function taskReviewPriority(status: TaskState, dueAt: string | undefined, now: number): 0 | 1 | null {
  if (status !== "needs_review") return null;
  return dueAt !== undefined && Date.parse(dueAt) < now ? alertPriority.overdueReview : alertPriority.review;
}

export function isUnread(ownerId: string, statusId: string, marks: readonly ReadMark[]): boolean {
  return !marks.some((mark) => mark.ownerId === ownerId && mark.statusId === statusId);
}

export function compareAlerts(a: AlertKey, b: AlertKey): number {
  return a[0] - b[0] || Date.parse(b[1]) - Date.parse(a[1]) || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
}
