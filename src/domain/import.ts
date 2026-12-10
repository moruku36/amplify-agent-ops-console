import type { SourceSnapshot } from './types';

export type SnapshotState<S extends SourceSnapshot = SourceSnapshot> = {
  readonly snapshot: S;
  /** Derived on the server at import time, never supplied by the payload. */
  readonly importedAt: string;
};

export type ImportRejectionReason = 'duplicate_revision' | 'stale';

export type ImportResult<S extends SourceSnapshot = SourceSnapshot> =
  | { readonly status: 'applied'; readonly state: SnapshotState<S> }
  | { readonly status: 'unchanged'; readonly state: SnapshotState<S> }
  | {
      readonly status: 'rejected';
      readonly reason: ImportRejectionReason;
      readonly state: SnapshotState<S>;
    };

function canonicalImportedAt(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    throw new RangeError('importedAt must be a valid ISO-8601 timestamp.');
  }
  return new Date(parsed).toISOString();
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableStringify(
            (value as Record<string, unknown>)[key],
          )}`,
      );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Merges a validated snapshot into the last good state for one source.
 *
 * - Same revision and same payload is a no-op.
 * - Same revision with different content is rejected.
 * - An observation that is not strictly newer is rejected as stale.
 * - Rejections retain the previous state, so an invalid or old import can
 *   never erase good data.
 */
export function applySnapshot<S extends SourceSnapshot>(
  current: SnapshotState<S> | undefined,
  incoming: S,
  importedAt: string,
): ImportResult<S> {
  const imported = canonicalImportedAt(importedAt);

  if (current === undefined) {
    return { status: 'applied', state: { snapshot: incoming, importedAt: imported } };
  }

  if (current.snapshot.source !== incoming.source) {
    throw new TypeError('Cannot apply a snapshot to a different source.');
  }

  if (current.snapshot.revision === incoming.revision) {
    if (stableStringify(current.snapshot) === stableStringify(incoming)) {
      return { status: 'unchanged', state: current };
    }
    return { status: 'rejected', reason: 'duplicate_revision', state: current };
  }

  if (Date.parse(incoming.observedAt) <= Date.parse(current.snapshot.observedAt)) {
    return { status: 'rejected', reason: 'stale', state: current };
  }

  return { status: 'applied', state: { snapshot: incoming, importedAt: imported } };
}
