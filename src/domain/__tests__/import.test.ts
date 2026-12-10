import { describe, expect, it } from 'vitest';

import { demoTasksSnapshot } from '../fixtures';
import { applySnapshot, type SnapshotState } from '../import';
import type { SourceSnapshot, TaskSnapshot } from '../types';

const IMPORTED_AT = '2026-12-10T09:00:00.000Z';

function appliedState(snapshot: TaskSnapshot = demoTasksSnapshot): SnapshotState<TaskSnapshot> {
  const result = applySnapshot(undefined, snapshot, IMPORTED_AT);
  expect(result.status).toBe('applied');
  if (result.status !== 'applied') throw new Error('Expected the first snapshot to apply.');
  return result.state;
}

function withFirstTaskTitle(snapshot: TaskSnapshot, title: string): TaskSnapshot {
  return {
    ...snapshot,
    items: snapshot.items.map((item, index) =>
      index === 0 ? { ...item, title } : item,
    ),
  };
}

describe('snapshot import', () => {
  it('applies the first snapshot and derives import time from the server value', () => {
    const result = applySnapshot(
      undefined,
      demoTasksSnapshot,
      '2026-12-10T18:00:00+09:00',
    );
    expect(result.status).toBe('applied');
    if (result.status !== 'applied') return;
    expect(result.state.snapshot).toBe(demoTasksSnapshot);
    expect(result.state.importedAt).toBe('2026-12-10T09:00:00.000Z');
  });

  it('treats an identical revision as a no-op and keeps the original import time', () => {
    const current = appliedState();
    const result = applySnapshot(current, demoTasksSnapshot, '2026-12-10T10:00:00.000Z');
    expect(result.status).toBe('unchanged');
    expect(result.state).toBe(current);
    expect(result.state.importedAt).toBe(IMPORTED_AT);
  });

  it('rejects the same revision with different content', () => {
    const current = appliedState();
    const changed = withFirstTaskTitle(demoTasksSnapshot, '内容だけを変更したタスク');
    const result = applySnapshot(current, changed, '2026-12-10T10:00:00.000Z');
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('duplicate_revision');
    expect(result.state).toBe(current);
  });

  it('ignores an older observation even when the revision is new', () => {
    const current = appliedState();
    const stale: TaskSnapshot = {
      ...demoTasksSnapshot,
      revision: 'demo-tasks-newer-revision',
      observedAt: '2026-12-10T08:49:59.999Z',
    };
    const result = applySnapshot(current, stale, '2026-12-10T10:00:00.000Z');
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('stale');
    expect(result.state).toBe(current);
  });

  it('treats an equal observation time with a new revision as stale', () => {
    const current = appliedState();
    const result = applySnapshot(
      current,
      { ...demoTasksSnapshot, revision: 'demo-tasks-same-time' },
      '2026-12-10T10:00:00.000Z',
    );
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('stale');
  });

  it('applies a new revision with a newer observation time', () => {
    const current = appliedState();
    const next: TaskSnapshot = {
      ...demoTasksSnapshot,
      revision: 'demo-tasks-next',
      observedAt: '2026-12-10T09:30:00.000Z',
      items: [
        ...demoTasksSnapshot.items,
        {
          id: 'task-demo-new',
          agentRole: 'sales',
          title: '新しい確認項目',
          status: 'needs_review',
          updatedAt: '2026-12-10T09:15:00.000Z',
        },
      ],
    };
    const result = applySnapshot(current, next, '2026-12-10T10:00:00.000Z');
    expect(result.status).toBe('applied');
    if (result.status !== 'applied') return;
    expect(result.state.snapshot).toBe(next);
    expect(result.state.importedAt).toBe('2026-12-10T10:00:00.000Z');
  });

  it('refuses to merge snapshots from different sources', () => {
    const quotaState = applySnapshot(
      undefined,
      {
        schemaVersion: 1,
        source: 'quotas',
        revision: 'quota-revision',
        observedAt: '2026-01-06T08:00:00.000Z',
        items: [],
      },
      IMPORTED_AT,
    );
    if (quotaState.status !== 'applied') throw new Error('Expected quota snapshot.');

    expect(() =>
      applySnapshot<SourceSnapshot>(
        quotaState.state,
        demoTasksSnapshot,
        '2026-12-10T10:00:00.000Z',
      ),
    ).toThrow(TypeError);
  });
});
