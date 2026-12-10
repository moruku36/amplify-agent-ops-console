import { describe, expect, it } from 'vitest';

import {
  demoQuotasSnapshot,
  demoReadMarks,
  demoStatusSnapshot,
  demoTasksSnapshot,
} from '../../domain/fixtures';
import {
  buildDemoAttention,
  createInitialDemoState,
  demoReducer,
  filterQuotas,
  filterStatuses,
  filterTasks,
  groupAttention,
  hasActiveFilters,
  INITIAL_FILTERS,
  isStatusRead,
  resolveDetail,
  sourceForDetail,
  viewKey,
  type Filters,
} from '../model';

function withFilters(overrides: Partial<Filters>): Filters {
  return { ...INITIAL_FILTERS, ...overrides };
}

const tasks = demoTasksSnapshot.items;
const quotas = demoQuotasSnapshot.items;
const statuses = demoStatusSnapshot.items;

describe('demo state', () => {
  it('starts on home with the reproducible read mark', () => {
    const state = createInitialDemoState();
    expect(state.view).toEqual({ name: 'home' });
    expect(state.filters).toEqual(INITIAL_FILTERS);
    expect(state.readMarks).toEqual(demoReadMarks);
    expect(state.announcement).toBe('');
    expect(state.readMarks).not.toBe(demoReadMarks);
  });

  it('groups the seven initial attention items into three categories', () => {
    const state = createInitialDemoState();
    const attention = buildDemoAttention(state.readMarks);
    const groups = groupAttention(attention);

    expect(attention).toHaveLength(7);
    expect(groups.tasks).toHaveLength(2);
    expect(groups.quotas).toHaveLength(3);
    expect(groups.status).toHaveLength(2);
    expect(groups.tasks[0]?.kind).toBe('task_overdue');
    expect(groups.quotas[0]?.kind).toBe('quota_low');
    expect(groups.status.map((item) => item.id)).toEqual([
      'status-demo-unread-media',
      'status-demo-unread-research',
    ]);
  });

  it('opens detail from home and returns to home', () => {
    const target = { kind: 'task' as const, id: 'task-demo-overdue-review' };
    let state = demoReducer(createInitialDemoState(), {
      type: 'open-detail',
      target,
    });
    expect(state.view).toEqual({ name: 'detail', target, from: 'home' });
    expect(resolveDetail(target)).toMatchObject({ kind: 'task' });

    state = demoReducer(state, { type: 'back' });
    expect(state.view).toEqual({ name: 'home' });
  });

  it('opens detail from a list and returns to that list', () => {
    const target = { kind: 'status' as const, id: 'status-demo-unread-media' };
    let state = demoReducer(createInitialDemoState(), {
      type: 'go-list',
      tab: 'status',
    });
    state = demoReducer(state, { type: 'open-detail', target });
    expect(state.view).toEqual({ name: 'detail', target, from: 'status' });

    state = demoReducer(state, { type: 'back' });
    expect(state.view).toEqual({ name: 'list', tab: 'status' });
  });

  it('marks a share read and unread without duplicating marks', () => {
    const statusId = 'status-demo-unread-media';
    let state = demoReducer(createInitialDemoState(), {
      type: 'set-status-read',
      statusId,
      read: true,
    });

    expect(isStatusRead(state.readMarks, statusId)).toBe(true);
    expect(state.readMarks).toHaveLength(2);
    expect(state.announcement).toBe('状態共有を既読にしました。');
    expect(groupAttention(buildDemoAttention(state.readMarks)).status).toHaveLength(
      1,
    );

    state = demoReducer(state, {
      type: 'set-status-read',
      statusId,
      read: true,
    });
    expect(state.readMarks).toHaveLength(2);

    state = demoReducer(state, {
      type: 'set-status-read',
      statusId,
      read: false,
    });
    expect(isStatusRead(state.readMarks, statusId)).toBe(false);
    expect(state.readMarks).toHaveLength(1);
    expect(state.announcement).toBe('状態共有を未読に戻しました。');
  });

  it('resets view, filters, read marks, and announcements', () => {
    let state = demoReducer(createInitialDemoState(), {
      type: 'go-list',
      tab: 'status',
    });
    state = demoReducer(state, {
      type: 'set-filter',
      filters: { agent: 'research', readState: 'unread' },
    });
    state = demoReducer(state, {
      type: 'set-status-read',
      statusId: 'status-demo-unread-media',
      read: true,
    });

    state = demoReducer(state, { type: 'reset' });
    expect(state.view).toEqual({ name: 'home' });
    expect(state.filters).toEqual(INITIAL_FILTERS);
    expect(state.readMarks).toEqual(demoReadMarks);
    expect(isStatusRead(state.readMarks, 'status-demo-unread-media')).toBe(
      false,
    );
    expect(state.announcement).toBe('デモを初期状態に戻しました。');
  });

  it('clears filters without changing the view or read marks', () => {
    let state = demoReducer(createInitialDemoState(), {
      type: 'go-list',
      tab: 'tasks',
    });
    state = demoReducer(state, {
      type: 'set-filter',
      filters: { agent: 'media' },
    });
    const before = state.readMarks;

    state = demoReducer(state, { type: 'clear-filters' });
    expect(state.view).toEqual({ name: 'list', tab: 'tasks' });
    expect(state.filters).toEqual(INITIAL_FILTERS);
    expect(state.readMarks).toBe(before);
  });
});

describe('list filters', () => {
  it('filters tasks by agent and status and sorts newest first', () => {
    const media = filterTasks(tasks, withFilters({ agent: 'media' }));
    expect(media.map((task) => task.id)).toEqual(['task-demo-today-review']);

    const reviews = filterTasks(
      tasks,
      withFilters({ taskStatus: 'needs_review' }),
    );
    expect(reviews.map((task) => task.id)).toEqual([
      'task-demo-today-review',
      'task-demo-overdue-review',
    ]);

    const all = filterTasks(tasks, INITIAL_FILTERS);
    for (let index = 1; index < all.length; index += 1) {
      const previous = all[index - 1];
      const current = all[index];
      if (previous === undefined || current === undefined) continue;
      expect(Date.parse(previous.updatedAt)).toBeGreaterThanOrEqual(
        Date.parse(current.updatedAt),
      );
    }
  });

  it('filters quotas by low, unknown, and healthy', () => {
    expect(
      filterQuotas(quotas, withFilters({ quotaState: 'low' })).map(
        (quota) => quota.id,
      ),
    ).toEqual(['quota-demo-low', 'quota-demo-zero']);
    expect(
      filterQuotas(quotas, withFilters({ quotaState: 'unknown' })).map(
        (quota) => quota.id,
      ),
    ).toEqual(['quota-demo-unknown']);
    expect(
      filterQuotas(quotas, withFilters({ quotaState: 'healthy' })).map(
        (quota) => quota.id,
      ),
    ).toEqual(['quota-demo-healthy']);
  });

  it('filters status shares by agent, status, and read state', () => {
    expect(
      filterStatuses(statuses, demoReadMarks, withFilters({ agent: 'media' })).map(
        (status) => status.id,
      ),
    ).toEqual(['status-demo-unread-media']);
    expect(
      filterStatuses(
        statuses,
        demoReadMarks,
        withFilters({ statusState: 'waiting' }),
      ).map((status) => status.id),
    ).toEqual(['status-demo-unread-research']);
    expect(
      filterStatuses(
        statuses,
        demoReadMarks,
        withFilters({ readState: 'unread' }),
      ).map((status) => status.id),
    ).toEqual([
      'status-demo-unread-media',
      'status-demo-unread-research',
    ]);
    expect(
      filterStatuses(
        statuses,
        demoReadMarks,
        withFilters({ readState: 'read' }),
      ).map((status) => status.id),
    ).toEqual(['status-demo-read-dev']);
  });

  it('reflects newly read shares in the unread filter', () => {
    const state = demoReducer(createInitialDemoState(), {
      type: 'set-status-read',
      statusId: 'status-demo-unread-media',
      read: true,
    });
    expect(
      filterStatuses(
        statuses,
        state.readMarks,
        withFilters({ readState: 'unread' }),
      ).map((status) => status.id),
    ).toEqual(['status-demo-unread-research']);
    expect(
      filterStatuses(
        statuses,
        state.readMarks,
        withFilters({ readState: 'read' }),
      ).map((status) => status.id),
    ).toEqual([
      'status-demo-unread-media',
      'status-demo-read-dev',
    ]);
  });

  it('reports active filters only for the current tab', () => {
    const filters = withFilters({ agent: 'media', quotaState: 'low' });
    expect(hasActiveFilters(filters, 'tasks')).toBe(true);
    expect(hasActiveFilters(filters, 'quotas')).toBe(true);
    expect(hasActiveFilters(INITIAL_FILTERS, 'status')).toBe(false);
  });
});

describe('detail lookup', () => {
  it('resolves each detail kind and its source', () => {
    const task = resolveDetail({
      kind: 'task',
      id: 'task-demo-overdue-review',
    });
    const quota = resolveDetail({ kind: 'quota', id: 'quota-demo-low' });
    const status = resolveDetail({
      kind: 'status',
      id: 'status-demo-unread-media',
    });

    expect(task?.kind).toBe('task');
    expect(quota?.kind).toBe('quota');
    expect(status?.kind).toBe('status');
    if (task !== undefined) expect(sourceForDetail(task)).toBe('tasks');
    if (quota !== undefined) expect(sourceForDetail(quota)).toBe('quotas');
    if (status !== undefined) expect(sourceForDetail(status)).toBe('status');
  });

  it('returns undefined for an unknown target', () => {
    expect(resolveDetail({ kind: 'task', id: 'missing' })).toBeUndefined();
  });

  it('produces stable view keys', () => {
    expect(viewKey({ name: 'home' })).toBe('home');
    expect(viewKey({ name: 'list', tab: 'quotas' })).toBe('list:quotas');
    expect(
      viewKey({
        name: 'detail',
        target: { kind: 'task', id: 'task-1' },
        from: 'home',
      }),
    ).toBe('detail:task:task-1');
  });
});
