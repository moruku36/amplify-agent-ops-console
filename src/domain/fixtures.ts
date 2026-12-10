import type {
  QuotaSnapshot,
  ReadMark,
  SourceKey,
  SourceSnapshot,
  StatusSnapshot,
  TaskSnapshot,
} from './types';

/**
 * Synthetic scenario authored for the public demo. It contains no exported or
 * anonymized real data. All timestamps are canonical UTC and all links use the
 * reserved example.com domain.
 */
export const DEMO_NOW = '2026-12-10T09:00:00.000Z';

export const demoTasksSnapshot: TaskSnapshot = {
  schemaVersion: 1,
  source: 'tasks',
  revision: 'demo-tasks-2026-12-10',
  observedAt: '2026-12-10T08:50:00.000Z',
  items: [
    {
      id: 'task-demo-overdue-review',
      agentRole: 'development',
      title: '本番反映の承認を確認する',
      status: 'needs_review',
      updatedAt: '2026-12-09T23:00:00.000Z',
      dueAt: '2026-12-10T06:00:00.000Z',
      sourceRef: 'https://example.com/agent-ops-demo/tasks/overdue-review',
    },
    {
      id: 'task-demo-today-review',
      agentRole: 'media',
      title: '投稿文の最終確認',
      status: 'needs_review',
      updatedAt: '2026-12-10T07:30:00.000Z',
      dueAt: '2026-12-10T12:00:00.000Z',
    },
    {
      id: 'task-demo-active-research',
      agentRole: 'research',
      title: '比較表を更新する',
      status: 'active',
      updatedAt: '2026-12-10T08:00:00.000Z',
    },
    {
      id: 'task-demo-waiting-sales',
      agentRole: 'sales',
      title: '見積もり回答を待つ',
      status: 'waiting',
      updatedAt: '2026-12-09T10:00:00.000Z',
    },
    {
      id: 'task-demo-done-dev',
      agentRole: 'development',
      title: '依存更新の確認',
      status: 'done',
      updatedAt: '2026-12-09T09:00:00.000Z',
    },
  ],
};

export const demoQuotasSnapshot: QuotaSnapshot = {
  schemaVersion: 1,
  source: 'quotas',
  revision: 'demo-quotas-2026-12-10',
  observedAt: '2026-12-10T08:45:00.000Z',
  items: [
    {
      id: 'quota-demo-low',
      service: 'Demo LLM',
      scope: 'daily',
      unit: 'requests',
      remaining: 20,
      limit: 100,
      observedAt: '2026-12-10T08:00:00.000Z',
      resetAt: '2026-12-11T00:00:00.000Z',
      previous: {
        remaining: 40,
        observedAt: '2026-12-10T04:00:00.000Z',
      },
    },
    {
      id: 'quota-demo-zero',
      service: 'Demo Search',
      scope: 'monthly',
      unit: 'queries',
      remaining: 0,
      limit: 500,
      observedAt: '2026-12-10T08:10:00.000Z',
      resetAt: '2027-01-01T00:00:00.000Z',
    },
    {
      id: 'quota-demo-unknown',
      service: 'Demo Vision',
      scope: 'daily',
      unit: 'images',
      remaining: null,
      limit: 200,
      observedAt: '2026-12-10T08:20:00.000Z',
    },
    {
      id: 'quota-demo-healthy',
      service: 'Demo Audio',
      scope: 'daily',
      unit: 'minutes',
      remaining: 75,
      limit: 100,
      observedAt: '2026-12-10T08:30:00.000Z',
    },
  ],
};

export const demoStatusSnapshot: StatusSnapshot = {
  schemaVersion: 1,
  source: 'status',
  revision: 'demo-status-2026-12-10',
  observedAt: '2026-12-10T08:40:00.000Z',
  items: [
    {
      id: 'status-demo-unread-media',
      agentRole: 'media',
      status: 'done',
      summary: '週次レポートの下書きを共有しました。',
      publishedAt: '2026-12-10T08:40:00.000Z',
      sourceRef: 'https://example.com/agent-ops-demo/status/unread-media',
    },
    {
      id: 'status-demo-read-dev',
      agentRole: 'development',
      status: 'active',
      summary: '依存更新の検証中です。',
      publishedAt: '2026-12-10T07:00:00.000Z',
      sourceRef: 'https://example.com/agent-ops-demo/status/read-dev',
    },
    {
      id: 'status-demo-unread-research',
      agentRole: 'research',
      status: 'waiting',
      summary: '出典の確認待ちです。',
      publishedAt: '2026-12-09T23:30:00.000Z',
      sourceRef: 'https://example.com/agent-ops-demo/status/unread-research',
    },
  ],
};

export const demoSnapshots = {
  tasks: demoTasksSnapshot,
  quotas: demoQuotasSnapshot,
  status: demoStatusSnapshot,
} as const satisfies Readonly<Record<SourceKey, SourceSnapshot>>;

export const demoOwnerId = 'demo-owner';

export const demoReadMarks: readonly ReadMark[] = [
  {
    ownerId: demoOwnerId,
    statusId: 'status-demo-read-dev',
    readAt: '2026-12-10T07:05:00.000Z',
  },
];
