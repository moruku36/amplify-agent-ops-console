import type { IsoTimestamp, Quota, ReadMark, StatusUpdate, Task } from './types';

export const DEFAULT_LOW_QUOTA_PERCENT = 20;

export type LowQuotaThreshold =
  | { readonly kind: 'percent'; readonly percent: number }
  | { readonly kind: 'absolute'; readonly remaining: number };

export const DEFAULT_LOW_QUOTA_THRESHOLD: LowQuotaThreshold = {
  kind: 'percent',
  percent: DEFAULT_LOW_QUOTA_PERCENT,
};

/** Service -> scope -> threshold override. */
export type QuotaThresholdOverrides = Readonly<
  Record<string, Readonly<Record<string, LowQuotaThreshold>>>
>;

export const ATTENTION_PRIORITIES = {
  taskOverdue: 0,
  taskReview: 1,
  quotaLow: 2,
  quotaUnknown: 3,
  statusUnread: 4,
} as const;

type AttentionBase = {
  readonly priority: number;
  readonly id: string;
  readonly timestamp: IsoTimestamp;
};

export type AttentionItem =
  | (AttentionBase & {
      readonly kind: 'task_overdue';
      readonly task: Task;
    })
  | (AttentionBase & {
      readonly kind: 'task_review';
      readonly task: Task;
    })
  | (AttentionBase & {
      readonly kind: 'quota_low';
      readonly quota: Quota;
      readonly threshold: LowQuotaThreshold;
      readonly ratioPercent: number | null;
      readonly reason: 'zero' | 'threshold';
    })
  | (AttentionBase & {
      readonly kind: 'quota_unknown';
      readonly quota: Quota;
    })
  | (AttentionBase & {
      readonly kind: 'status_unread';
      readonly status: StatusUpdate;
    });

export type QuotaPace =
  | {
      readonly status: 'available';
      readonly elapsedHours: number;
      readonly consumed: number;
      readonly perHour: number;
    }
  | {
      readonly status: 'insufficient';
      readonly reason:
        | 'missing_previous'
        | 'unknown_remaining'
        | 'invalid_interval'
        | 'replenished';
    };

export type AttentionInput = {
  readonly tasks: readonly Task[];
  readonly quotas: readonly Quota[];
  readonly statuses: readonly StatusUpdate[];
  readonly now: IsoTimestamp;
  readonly ownerId: string;
  readonly readMarks?: readonly ReadMark[];
  readonly defaultLowQuotaThreshold?: LowQuotaThreshold;
  readonly lowQuotaThresholds?: QuotaThresholdOverrides;
};

function assertThreshold(threshold: LowQuotaThreshold): void {
  if (threshold.kind === 'percent') {
    if (
      !Number.isFinite(threshold.percent) ||
      threshold.percent < 0 ||
      threshold.percent > 100
    ) {
      throw new RangeError('A percentage quota threshold must be between 0 and 100.');
    }
    return;
  }
  if (threshold.kind === 'absolute') {
    if (!Number.isFinite(threshold.remaining) || threshold.remaining < 0) {
      throw new RangeError('An absolute quota threshold must be non-negative.');
    }
    return;
  }
  throw new TypeError('Unknown quota threshold kind.');
}

function thresholdFor(
  quota: Quota,
  fallback: LowQuotaThreshold,
  overrides: QuotaThresholdOverrides | undefined,
): LowQuotaThreshold {
  return overrides?.[quota.service]?.[quota.scope] ?? fallback;
}

type QuotaEvaluation = {
  readonly low: boolean;
  readonly threshold: LowQuotaThreshold;
  readonly ratioPercent: number | null;
  readonly reason: 'zero' | 'threshold' | null;
};

export type QuotaLevel = 'low' | 'unknown' | 'healthy';

function evaluateQuota(
  quota: Quota,
  threshold: LowQuotaThreshold,
): QuotaEvaluation {
  assertThreshold(threshold);

  if (quota.remaining === null) {
    return { low: false, threshold, ratioPercent: null, reason: null };
  }

  const ratioPercent =
    quota.limit === undefined ? null : (quota.remaining / quota.limit) * 100;

  // Zero is known data and always warrants attention, even without a limit.
  if (quota.remaining === 0) {
    return { low: true, threshold, ratioPercent, reason: 'zero' };
  }

  if (threshold.kind === 'absolute') {
    const low = quota.remaining <= threshold.remaining;
    return { low, threshold, ratioPercent, reason: low ? 'threshold' : null };
  }

  if (quota.limit === undefined) {
    // With no limit and no explicit absolute threshold, "low" is undeterminable.
    return { low: false, threshold, ratioPercent, reason: null };
  }

  // Compare multiplicatively so exactly 20% is inclusive without float drift.
  const low = quota.remaining * 100 <= quota.limit * threshold.percent;
  return { low, threshold, ratioPercent, reason: low ? 'threshold' : null };
}

/** Classifies one quota for list filters and detail labels. */
export function classifyQuota(
  quota: Quota,
  threshold: LowQuotaThreshold = DEFAULT_LOW_QUOTA_THRESHOLD,
): QuotaLevel {
  assertThreshold(threshold);
  if (quota.remaining === null) return 'unknown';
  return evaluateQuota(quota, threshold).low ? 'low' : 'healthy';
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareAttention(left: AttentionItem, right: AttentionItem): number {
  if (left.priority !== right.priority) return left.priority - right.priority;

  const byTime = Date.parse(right.timestamp) - Date.parse(left.timestamp);
  if (byTime !== 0) return byTime;

  const byId = compareStrings(left.id, right.id);
  if (byId !== 0) return byId;

  return compareStrings(left.kind, right.kind);
}

/**
 * Builds the home attention queue in a deterministic order:
 * overdue reviews, other reviews, low quotas, unknown quotas, unread status.
 * Newest first within a priority, then stable ID, then kind.
 */
export function buildAttentionQueue(input: AttentionInput): AttentionItem[] {
  const nowMs = Date.parse(input.now);
  if (!Number.isFinite(nowMs)) {
    throw new RangeError('now must be a valid ISO-8601 timestamp.');
  }

  const fallback = input.defaultLowQuotaThreshold ?? DEFAULT_LOW_QUOTA_THRESHOLD;
  assertThreshold(fallback);

  const items: AttentionItem[] = [];

  for (const task of input.tasks) {
    if (task.status !== 'needs_review') continue;
    const overdue = task.dueAt !== undefined && Date.parse(task.dueAt) < nowMs;
    items.push(
      overdue
        ? {
            kind: 'task_overdue',
            priority: ATTENTION_PRIORITIES.taskOverdue,
            id: task.id,
            timestamp: task.updatedAt,
            task,
          }
        : {
            kind: 'task_review',
            priority: ATTENTION_PRIORITIES.taskReview,
            id: task.id,
            timestamp: task.updatedAt,
            task,
          },
    );
  }

  for (const quota of input.quotas) {
    if (quota.remaining === null) {
      items.push({
        kind: 'quota_unknown',
        priority: ATTENTION_PRIORITIES.quotaUnknown,
        id: quota.id,
        timestamp: quota.observedAt,
        quota,
      });
      continue;
    }

    const threshold = thresholdFor(quota, fallback, input.lowQuotaThresholds);
    const evaluation = evaluateQuota(quota, threshold);
    if (!evaluation.low || evaluation.reason === null) continue;

    items.push({
      kind: 'quota_low',
      priority: ATTENTION_PRIORITIES.quotaLow,
      id: quota.id,
      timestamp: quota.observedAt,
      quota,
      threshold: evaluation.threshold,
      ratioPercent: evaluation.ratioPercent,
      reason: evaluation.reason,
    });
  }

  const readStatusIds = new Set(
    (input.readMarks ?? [])
      .filter((mark) => mark.ownerId === input.ownerId)
      .map((mark) => mark.statusId),
  );

  for (const status of input.statuses) {
    if (readStatusIds.has(status.id)) continue;
    items.push({
      kind: 'status_unread',
      priority: ATTENTION_PRIORITIES.statusUnread,
      id: status.id,
      timestamp: status.publishedAt,
      status,
    });
  }

  return items.sort(compareAttention);
}

/**
 * Uses only the two attached observations. The caller is responsible for
 * attaching a sample from the same service, scope, unit and reset window.
 */
export function calculateQuotaPace(quota: Quota): QuotaPace {
  if (quota.remaining === null) {
    return { status: 'insufficient', reason: 'unknown_remaining' };
  }
  if (quota.previous === undefined) {
    return { status: 'insufficient', reason: 'missing_previous' };
  }

  const elapsedMs = Date.parse(quota.observedAt) - Date.parse(quota.previous.observedAt);
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return { status: 'insufficient', reason: 'invalid_interval' };
  }

  const consumed = quota.previous.remaining - quota.remaining;
  if (consumed < 0) {
    return { status: 'insufficient', reason: 'replenished' };
  }

  const elapsedHours = elapsedMs / 3_600_000;
  return {
    status: 'available',
    elapsedHours,
    consumed,
    perHour: consumed / elapsedHours,
  };
}
