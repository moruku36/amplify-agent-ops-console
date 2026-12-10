import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FRESHNESS_HOURS,
  classifyFreshness,
  classifySourceFreshness,
} from '../freshness';

const NOW = '2026-01-06T12:00:00.000Z';

describe('freshness', () => {
  it('treats exactly the threshold as fresh and one millisecond over as stale', () => {
    expect(
      classifyFreshness('2026-01-05T00:00:00.000Z', NOW, 36),
    ).toBe('fresh');
    expect(
      classifyFreshness('2026-01-04T23:59:59.999Z', NOW, 36),
    ).toBe('stale');
  });

  it('uses 8 hours for the lounge and 36 hours for tasks and quotas', () => {
    expect(DEFAULT_FRESHNESS_HOURS).toEqual({
      tasks: 36,
      quotas: 36,
      status: 8,
    });
    expect(
      classifySourceFreshness('status', '2026-01-06T04:00:00.000Z', NOW),
    ).toBe('fresh');
    expect(
      classifySourceFreshness('status', '2026-01-06T03:59:59.999Z', NOW),
    ).toBe('stale');
  });

  it('rejects invalid configuration instead of silently guessing', () => {
    expect(() => classifyFreshness('not-a-date', NOW, 8)).toThrow(RangeError);
    expect(() => classifyFreshness(NOW, NOW, -1)).toThrow(RangeError);
  });
});
