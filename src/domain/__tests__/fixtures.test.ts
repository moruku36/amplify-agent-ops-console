import { describe, expect, it } from 'vitest';

import { DEMO_NOW, demoReadMarks, demoSnapshots } from '../fixtures';
import { validateSnapshot } from '../schema';
import { SOURCE_KEYS } from '../types';

describe('demo fixtures', () => {
  it('provides exactly one snapshot for each of the three sources', () => {
    expect(Object.keys(demoSnapshots).sort()).toEqual([...SOURCE_KEYS].sort());
    for (const source of SOURCE_KEYS) {
      expect(demoSnapshots[source].source).toBe(source);
    }
  });

  it('keeps every fixture valid under the shared schema', () => {
    for (const snapshot of Object.values(demoSnapshots)) {
      expect(validateSnapshot(snapshot).ok).toBe(true);
    }
  });

  it('uses clearly synthetic IDs and reserved example.com links', () => {
    for (const snapshot of Object.values(demoSnapshots)) {
      expect(snapshot.revision).toContain('demo-');
      for (const item of snapshot.items) {
        expect(item.id).toContain('-demo-');
      }
    }

    for (const item of demoSnapshots.tasks.items) {
      if (item.sourceRef !== undefined) {
        expect(new URL(item.sourceRef).hostname).toBe('example.com');
      }
    }
    for (const item of demoSnapshots.status.items) {
      expect(new URL(item.sourceRef).hostname).toBe('example.com');
    }
  });

  it('uses a fixed clock and fixed read marks for a reproducible demo', () => {
    expect(DEMO_NOW).toBe('2026-12-10T09:00:00.000Z');
    expect(demoReadMarks).toHaveLength(1);
    expect(demoReadMarks[0]?.statusId).toBe('status-demo-read-dev');
  });
});
