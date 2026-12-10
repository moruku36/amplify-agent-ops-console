import { describe, expect, it } from 'vitest';

import { demoSnapshots } from '../fixtures';
import {
  MAX_ITEMS_PER_SNAPSHOT,
  parseSnapshotJson,
  validateSnapshot,
  type ValidationIssueCode,
  type ValidationResult,
} from '../schema';

const validTask = {
  id: 'task-1',
  agentRole: 'media',
  title: '確認用のタスク',
  status: 'needs_review',
  updatedAt: '2026-01-06T08:00:00.000Z',
};

function taskSnapshot(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    schemaVersion: 1,
    source: 'tasks',
    revision: 'revision-1',
    observedAt: '2026-01-06T08:30:00.000Z',
    items: [{ ...validTask }],
    ...overrides,
  };
}

function expectFailure(result: ValidationResult, code: ValidationIssueCode): void {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('Expected validation to fail.');
  expect(result.issues.map((issue) => issue.code)).toContain(code);
}

describe('snapshot schema', () => {
  it('accepts all three deterministic fixture sources', () => {
    for (const snapshot of Object.values(demoSnapshots)) {
      const result = validateSnapshot(snapshot);
      expect(result.ok).toBe(true);
    }
  });

  it('normalizes UTC timestamps to canonical milliseconds', () => {
    const result = validateSnapshot(taskSnapshot());
    expect(result.ok).toBe(true);
    if (!result.ok || result.snapshot.source !== 'tasks') return;
    expect(result.snapshot.observedAt).toBe('2026-01-06T08:30:00.000Z');
    expect(result.snapshot.items[0]?.updatedAt).toBe('2026-01-06T08:00:00.000Z');
  });

  it('keeps unknown quota values distinct from zero', () => {
    const result = validateSnapshot({
      schemaVersion: 1,
      source: 'quotas',
      revision: 'revision-1',
      observedAt: '2026-01-06T08:30:00.000Z',
      items: [
        {
          id: 'quota-unknown',
          service: 'Demo LLM',
          scope: 'daily',
          unit: 'requests',
          remaining: null,
          observedAt: '2026-01-06T08:00:00.000Z',
        },
        {
          id: 'quota-zero',
          service: 'Demo LLM',
          scope: 'daily',
          unit: 'requests',
          remaining: 0,
          observedAt: '2026-01-06T08:00:00.000Z',
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.snapshot.source !== 'quotas') return;
    expect(result.snapshot.items[0]?.remaining).toBeNull();
    expect(result.snapshot.items[1]?.remaining).toBe(0);
  });

  it('rejects an unsupported schema version', () => {
    expectFailure(
      validateSnapshot(taskSnapshot({ schemaVersion: 2 })),
      'invalid_schema_version',
    );
  });

  it('rejects missing and unknown fields', () => {
    const missing = taskSnapshot();
    const items = missing.items as Record<string, unknown>[];
    delete items[0]?.title;
    expectFailure(validateSnapshot(missing), 'missing_field');

    expectFailure(
      validateSnapshot(taskSnapshot({ extra: 'not allowed' })),
      'unknown_field',
    );
  });

  it('rejects an unknown status value', () => {
    expectFailure(
      validateSnapshot(
        taskSnapshot({
          items: [{ ...validTask, status: 'blocked' }],
        }),
      ),
      'invalid_enum',
    );
  });

  it('rejects non-HTTPS and credential-bearing source references', () => {
    expectFailure(
      validateSnapshot(
        taskSnapshot({
          items: [{ ...validTask, sourceRef: 'http://example.com/task' }],
        }),
      ),
      'invalid_reference',
    );
    expectFailure(
      validateSnapshot(
        taskSnapshot({
          items: [
            {
              ...validTask,
              sourceRef: 'https://user:secret@example.com/task',
            },
          ],
        }),
      ),
      'invalid_reference',
    );
  });

  it('rejects timezone offsets and impossible calendar dates', () => {
    expectFailure(
      validateSnapshot(
        taskSnapshot({ observedAt: '2026-01-06T09:00:00+09:00' }),
      ),
      'invalid_timestamp',
    );
    expectFailure(
      validateSnapshot(
        taskSnapshot({ observedAt: '2026-02-30T09:00:00Z' }),
      ),
      'invalid_timestamp',
    );
  });

  it('rejects duplicate IDs inside one snapshot', () => {
    expectFailure(
      validateSnapshot(taskSnapshot({ items: [validTask, validTask] })),
      'duplicate_id',
    );
  });

  it('rejects more than the per-source item limit', () => {
    const items = Array.from({ length: MAX_ITEMS_PER_SNAPSHOT + 1 }, (_, index) => ({
      ...validTask,
      id: `task-${index}`,
    }));
    expectFailure(validateSnapshot(taskSnapshot({ items })), 'too_many_items');
  });

  it('rejects snapshots larger than 64 KiB using UTF-8 byte size', () => {
    const oversized = JSON.stringify(
      taskSnapshot({ revision: 'あ'.repeat(22_000) }),
    );
    expectFailure(parseSnapshotJson(oversized), 'too_large');
  });

  it('reports malformed JSON without throwing', () => {
    expectFailure(parseSnapshotJson('{"schemaVersion":1,'), 'invalid_json');
  });
});
