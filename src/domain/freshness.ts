import type { IsoTimestamp, SourceKey } from './types';

/**
 * Proposed defaults from the design: 8 hours for the lounge and 36 hours for
 * tasks and quotas. The lounge threshold is elapsed time, not business hours.
 */
export const DEFAULT_FRESHNESS_HOURS: Readonly<Record<SourceKey, number>> = {
  tasks: 36,
  quotas: 36,
  status: 8,
};

export type Freshness = 'fresh' | 'stale';

/**
 * Stale means the observation is older than the threshold; an observation at
 * exactly the threshold is still fresh. Future timestamps are treated as
 * fresh, but the schema and import path remain the authority for validity.
 */
export function classifyFreshness(
  observedAt: IsoTimestamp,
  now: IsoTimestamp,
  thresholdHours: number,
): Freshness {
  const observed = Date.parse(observedAt);
  const current = Date.parse(now);
  if (!Number.isFinite(observed) || !Number.isFinite(current)) {
    throw new RangeError('Freshness inputs must be valid ISO-8601 timestamps.');
  }
  if (!Number.isFinite(thresholdHours) || thresholdHours < 0) {
    throw new RangeError('Freshness threshold must be a non-negative number of hours.');
  }
  return current - observed > thresholdHours * 3_600_000 ? 'stale' : 'fresh';
}

export function classifySourceFreshness(
  source: SourceKey,
  observedAt: IsoTimestamp,
  now: IsoTimestamp,
): Freshness {
  return classifyFreshness(observedAt, now, DEFAULT_FRESHNESS_HOURS[source]);
}
