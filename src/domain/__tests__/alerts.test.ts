import { describe, expect, it } from 'vitest';

import {
  buildAttentionQueue,
  calculateQuotaPace,
  type AttentionInput,
  type AttentionItem,
} from '../alerts';
import {
  DEMO_NOW,
  demoOwnerId,
  demoQuotasSnapshot,
  demoReadMarks,
  demoStatusSnapshot,
  demoTasksSnapshot,
} from '../fixtures';
import type { Quota, ReadMark, StatusUpdate, Task } from '../types';

const baseTask: Task = {
  id: 'task-1',
  agentRole: 'media',
  title: '確認用のタスク',
  status: 'needs_review',
  updatedAt: '2026-01-06T08:00:00.000Z',
};

const baseQuota: Quota = {
  id: 'quota-1',
  service: 'Demo LLM',
  scope: 'daily',
  unit: 'requests',
  remaining: 50,
  limit: 100,
  observedAt: '2026-01-06T08:00:00.000Z',
};

const baseStatus: StatusUpdate = {
  id: 'status-1',
  agentRole: 'media',
  status: 'active',
  summary: '確認用の状態共有',
  publishedAt: '2026-01-06T08:00:00.000Z',
  sourceRef: 'https://example.com/agent-ops-demo/status/1',
};

function task(overrides: Partial<Task> = {}): Task {
  return { ...baseTask, ...overrides };
}

function quota(overrides: Partial<Quota> = {}): Quota {
  return { ...baseQuota, ...overrides };
}

function status(overrides: Partial<StatusUpdate> = {}): StatusUpdate {
  return { ...baseStatus, ...overrides };
}

function build(overrides: Partial<AttentionInput> = {}): AttentionItem[] {
  return buildAttentionQueue({
    tasks: [],
    quotas: [],
    statuses: [],
    now: DEMO_NOW,
    ownerId: demoOwnerId,
    ...overrides,
  });
}

function findKind<K extends AttentionItem['kind']>(
  items: readonly AttentionItem[],
  kind: K,
): Extract<AttentionItem, { kind: K }> | undefined {
  return items.find(
    (item): item is Extract<AttentionItem, { kind: K }> => item.kind === kind,
  );
}

describe('home attention queue', () => {
  it('distinguishes unknown remaining from zero remaining', () => {
    const items = build({
      quotas: [
        quota({ id: 'quota-unknown', remaining: null }),
        quota({ id: 'quota-zero', remaining: 0 }),
      ],
    });

    expect(items.map((item) => item.kind)).toEqual(['quota_low', 'quota_unknown']);

    const low = findKind(items, 'quota_low');
    expect(low?.quota.id).toBe('quota-zero');
    expect(low?.quota.remaining).toBe(0);
    expect(low?.reason).toBe('zero');
    expect(low?.ratioPercent).toBe(0);

    const unknown = findKind(items, 'quota_unknown');
    expect(unknown?.quota.id).toBe('quota-unknown');
    expect(unknown?.quota.remaining).toBeNull();
  });

  it('treats exactly 20% as low and 20% plus a fraction as not low', () => {
    const exactly = build({
      quotas: [quota({ remaining: 20, limit: 100 })],
    });
    expect(exactly).toHaveLength(1);
    const item = findKind(exactly, 'quota_low');
    expect(item?.ratioPercent).toBe(20);
    expect(item?.reason).toBe('threshold');

    const above = build({
      quotas: [quota({ remaining: 20.0001, limit: 100 })],
    });
    expect(above).toHaveLength(0);
  });

  it('treats zero without a limit as low but cannot infer low from another positive value', () => {
    const zeroWithoutLimit = build({
      quotas: [quota({ remaining: 0, limit: undefined })],
    });
    expect(findKind(zeroWithoutLimit, 'quota_low')?.reason).toBe('zero');

    const positiveWithoutLimit = build({
      quotas: [quota({ remaining: 30, limit: undefined })],
    });
    expect(positiveWithoutLimit).toHaveLength(0);
  });

  it('supports an absolute threshold and per-service/scope overrides', () => {
    const noThreshold = build({
      quotas: [quota({ remaining: 30, limit: undefined })],
    });
    expect(noThreshold).toHaveLength(0);

    const absolute = build({
      quotas: [quota({ remaining: 30, limit: undefined })],
      lowQuotaThresholds: {
        'Demo LLM': { daily: { kind: 'absolute', remaining: 35 } },
      },
    });
    const absoluteItem = findKind(absolute, 'quota_low');
    expect(absoluteItem?.reason).toBe('threshold');
    expect(absoluteItem?.threshold).toEqual({ kind: 'absolute', remaining: 35 });

    const percent = build({
      quotas: [quota({ remaining: 35, limit: 100 })],
      lowQuotaThresholds: {
        'Demo LLM': { daily: { kind: 'percent', percent: 40 } },
      },
    });
    expect(findKind(percent, 'quota_low')?.ratioPercent).toBe(35);
  });

  it('rejects invalid threshold configuration', () => {
    expect(() =>
      build({ defaultLowQuotaThreshold: { kind: 'percent', percent: 101 } }),
    ).toThrow(RangeError);
    expect(() =>
      build({ defaultLowQuotaThreshold: { kind: 'absolute', remaining: -1 } }),
    ).toThrow(RangeError);
  });

  it('does not treat an overdue active task as a review request', () => {
    const items = build({
      tasks: [
        task({ id: 'task-active', status: 'active', dueAt: '2026-01-01T00:00:00.000Z' }),
        task({ id: 'task-waiting', status: 'waiting' }),
        task({ id: 'task-done', status: 'done' }),
      ],
    });
    expect(items).toHaveLength(0);
  });

  it('uses a strict deadline boundary for overdue reviews', () => {
    const atDeadline = build({ tasks: [task({ dueAt: DEMO_NOW })] });
    expect(atDeadline[0]?.kind).toBe('task_review');

    const beforeDeadline = build({
      tasks: [task({ dueAt: '2026-01-06T08:59:59.999Z' })],
    });
    expect(beforeDeadline[0]?.kind).toBe('task_overdue');
  });

  it('orders priorities and newest-first timestamps deterministically', () => {
    const items = build({
      tasks: demoTasksSnapshot.items,
      quotas: demoQuotasSnapshot.items,
      statuses: demoStatusSnapshot.items,
      readMarks: demoReadMarks,
    });

    expect(items.map((item) => item.id)).toEqual([
      'task-demo-overdue-review',
      'task-demo-today-review',
      'quota-demo-zero',
      'quota-demo-low',
      'quota-demo-unknown',
      'status-demo-unread-media',
      'status-demo-unread-research',
    ]);

    for (let index = 1; index < items.length; index += 1) {
      const previous = items[index - 1];
      const current = items[index];
      if (previous === undefined || current === undefined) continue;
      expect(previous.priority).toBeLessThanOrEqual(current.priority);
      if (previous.priority === current.priority) {
        expect(Date.parse(previous.timestamp)).toBeGreaterThanOrEqual(
          Date.parse(current.timestamp),
        );
      }
    }
  });

  it('produces the same queue regardless of input order', () => {
    const forward = build({
      tasks: demoTasksSnapshot.items,
      quotas: demoQuotasSnapshot.items,
      statuses: demoStatusSnapshot.items,
      readMarks: demoReadMarks,
    });
    const reversed = build({
      tasks: [...demoTasksSnapshot.items].reverse(),
      quotas: [...demoQuotasSnapshot.items].reverse(),
      statuses: [...demoStatusSnapshot.items].reverse(),
      readMarks: [...demoReadMarks].reverse(),
    });

    expect(reversed.map((item) => item.id)).toEqual(
      forward.map((item) => item.id),
    );
  });

  it('excludes only the current owner read marks', () => {
    const readByOwner: ReadMark = {
      ownerId: demoOwnerId,
      statusId: 'status-1',
      readAt: '2026-01-06T08:05:00.000Z',
    };
    const readBySomeoneElse: ReadMark = {
      ownerId: 'other-owner',
      statusId: 'status-2',
      readAt: '2026-01-06T08:05:00.000Z',
    };

    const items = build({
      statuses: [
        status({ id: 'status-1' }),
        status({ id: 'status-2' }),
      ],
      readMarks: [readByOwner, readBySomeoneElse],
    });

    expect(items.map((item) => item.id)).toEqual(['status-2']);
  });
});

describe('quota pace', () => {
  it('calculates pace from two comparable observations', () => {
    const pace = calculateQuotaPace(
      quota({
        remaining: 20,
        observedAt: '2026-01-06T08:00:00.000Z',
        previous: { remaining: 40, observedAt: '2026-01-06T04:00:00.000Z' },
      }),
    );
    expect(pace.status).toBe('available');
    if (pace.status !== 'available') return;
    expect(pace.consumed).toBe(20);
    expect(pace.elapsedHours).toBe(4);
    expect(pace.perHour).toBe(5);
  });

  it('reports insufficient data instead of guessing', () => {
    expect(calculateQuotaPace(quota())).toEqual({
      status: 'insufficient',
      reason: 'missing_previous',
    });

    expect(
      calculateQuotaPace(
        quota({
          remaining: null,
          previous: { remaining: 40, observedAt: '2026-01-06T04:00:00.000Z' },
        }),
      ),
    ).toEqual({ status: 'insufficient', reason: 'unknown_remaining' });

    expect(
      calculateQuotaPace(
        quota({
          previous: { remaining: 40, observedAt: '2026-01-06T08:00:00.000Z' },
        }),
      ),
    ).toEqual({ status: 'insufficient', reason: 'invalid_interval' });

    expect(
      calculateQuotaPace(
        quota({
          remaining: 60,
          previous: { remaining: 40, observedAt: '2026-01-06T04:00:00.000Z' },
        }),
      ),
    ).toEqual({ status: 'insufficient', reason: 'replenished' });
  });
});
