// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { HomeView } from '../components/HomeView';
import {
  classifyDecisionFields, DECISION_INBOX_DISCONNECTED_LABEL, toDecisionInboxInput,
  type DecisionCountPolicy, type DecisionInboxInput, type DecisionObservationEvidence,
} from '../ui/decisionInbox';

const POLICY: DecisionCountPolicy = {
  expectedScope: 'workspace-local', expectedRevision: 'rev-1',
  referenceUtc: '2026-12-12T05:00:00Z', maxAgeMs: 300_000,
};
const item = (id: string, decider: unknown, request: unknown) =>
  ({ id, classification: classifyDecisionFields(decider, request) });

function renderRegion(overrides?: Partial<DecisionObservationEvidence>) {
  cleanup();
  const decisionInbox: DecisionInboxInput | undefined = overrides && {
    policy: POLICY,
    evidence: {
      status: 'succeeded',
      coverage: 'complete',
      observedScope: POLICY.expectedScope, observedRevision: POLICY.expectedRevision,
      observedAt: '2026-12-12T04:58:00Z', items: [],
      ...overrides,
      expectedTotal: overrides.expectedTotal ?? overrides.items?.length ?? 0,
    },
  };
  render(
    <HomeView
      headingRef={{ current: null }} items={[]} onOpenDetail={() => {}}
      groups={{ tasks: [], quotas: [], status: [] }} decisionInbox={decisionInbox}
    />,
  );
  const el = screen.getByRole('region', { name: '私の判断待ち' });
  return { el, text: within(el).getByRole('status').textContent ?? '' };
}

afterEach(cleanup);
describe('DecisionInbox in HomeView', () => {
  it('renders disconnected local preview with default guidance when omitted', () => {
    const { el, text } = renderRegion();
    expect(text).toContain(DECISION_INBOX_DISCONNECTED_LABEL);
    expect(text).toMatch(/読み取り専用のローカルプレビュー.*デモ.*元のタスクボード/);
    expect(el.textContent ?? '').not.toMatch(/[0-9０-９]/);
  });

  it.each<readonly [string, Partial<DecisionObservationEvidence>, string]>([
    ['disconnected', { status: 'disconnected' }, DECISION_INBOX_DISCONNECTED_LABEL],
    ['unfetched', { status: 'unfetched' }, '未取得'],
    ['failed', { status: 'failed', observedAt: '2026-12-12T04:55:00Z' }, '最終正常観測時刻は不明'],
    ['partial', {
      coverage: 'partial', expectedTotal: 2, items: [item('p-1', 'self', '判断待ち')],
    }, '一部のみ取得'],
    ['unknown', { status: 'unknown' }, '現在の件数は判定不可'],
    ['future', { observedAt: '2026-12-12T05:10:00Z' }, '現在の件数は判定不可'],
    ['duplicate', {
      observedAt: '2026-12-12T04:00:00Z',
      items: [item('d-1', 'self', '判断待ち'), item('d-1', 'other', '判断待ち')],
    }, '現在の件数は判定不可'],
  ])('renders %s as unavailable with reason and board guidance', (_name, overrides, expected) => {
    const { el, text } = renderRegion(overrides);
    expect(text).toContain(expected);
    expect(text).toContain('元のタスクボード');
    expect(text).not.toContain('本人の判断待ち');
    expect(el.textContent ?? '').not.toMatch(/[0-9０-９]/);
    expect(el.querySelector('time')).toBeNull();
  });

  it('renders stale observation with validated UTC time and board guidance', () => {
    const observedAt = '2026-12-12T04:00:00Z';
    const { el, text } = renderRegion({ observedAt, items: [item('s-1', 'self', '判断待ち')] });
    expect(text).toMatch(/情報が古いため.*元のタスクボード/);
    expect(text).not.toMatch(/本人の判断待ち|最終|最後|s-1/);
    const time = el.querySelector('time');
    expect([time?.getAttribute('datetime'), time?.textContent]).toEqual([observedAt, observedAt]);
  });

  it('renders unconfirmed mixed counts with guidance and hides zero subsets', () => {
    const mixed = renderRegion({
      items: [
        item('m-1', 'self', '判断待ち'), item('u-1', 'unknown', '判断待ち'),
        item('u-2', 'self', '未分類'), item('e-1', 'other', '判断待ち'),
      ],
    });
    expect(mixed.text).toMatch(/総数は判定不可.*確認済みの本人分：1 件/);
    expect(mixed.text).toContain('判断者未確認 1 件・判断状態未確認 1 件');
    expect(mixed.text).toContain('元のタスクボードで判断者と判断状態を確認');
    expect(mixed.el.textContent).not.toMatch(/本人の判断待ち|3 件|4 件|m-1/);
    const zeroSubset = renderRegion({ items: [item('u-3', 'unknown', '判断待ち')] });
    expect(zeroSubset.text).toContain('判断者未確認 1 件');
    expect(zeroSubset.el.textContent).not.toMatch(/確認済みの本人分|判断状態未確認|0/);
  });

  it('renders exact positive, excluded-only zero, and empty zero counts', () => {
    const positive = renderRegion({
      items: [item('x-1', 'self', '判断待ち'), item('x-2', 'self', '判断待ち'),
        item('x-3', 'self', '判断不要')],
    });
    expect(positive.text).toMatch(/本人の判断待ち 2 件.*元のタスクボード/);
    expect(positive.el.textContent).not.toContain('x-1');
    const excluded = renderRegion({ items: [item('z-1', 'self', '判断済み')] });
    expect(excluded.text).toBe('本人の判断待ち 0 件');
    expect(renderRegion({}).text).toBe('本人の判断待ち 0 件');
  });
});

describe('App DecisionInbox integration', () => {
  const COUNT_RE = /[0-9０-９]+\s*件/;
  const baseEvidence: DecisionObservationEvidence = {
    status: 'succeeded',
    coverage: 'complete',
    observedScope: POLICY.expectedScope,
    observedRevision: POLICY.expectedRevision,
    observedAt: '2026-12-12T04:58:00Z',
    expectedTotal: 2,
    items: [item('t-1', 'self', '判断待ち'), item('t-2', 'self', '判断待ち')],
  };
  const inboxText = () =>
    screen.getByRole('region', { name: '私の判断待ち' }).textContent ?? '';

  const rawSnap = (evidence: Record<string, unknown>, policy: unknown = { ...POLICY }) =>
    ({ evidence: { ...baseEvidence, ...evidence }, policy });

  it('rejects malformed, sparse, and inherited raw snapshots without counts', () => {
    const { expectedTotal: _t, ...noTotal } = baseEvidence;
    const { maxAgeMs: _m, ...noMaxAge } = POLICY;
    const empty = { expectedTotal: 0, items: [] };
    const row = { id: 't-1', decider: 'self', requestLabel: '判断待ち' };
    const proto = (p: object, o: object) => Object.assign(Object.create(p), o);
    const malformedCases: readonly unknown[] = [
      undefined, null, {},
      { evidence: { ...baseEvidence, ...empty } },
      { evidence: { ...noTotal, items: [] }, policy: { ...POLICY } },
      rawSnap({ expectedTotal: 1, items: [] }),
      rawSnap(empty, noMaxAge),
      rawSnap(empty, { ...POLICY, maxAgeMs: '300000' }),
      rawSnap({ expectedTotal: '0', items: [] }),
      rawSnap({ expectedTotal: 0, items: null }),
      rawSnap({ status: 'ok', ...empty }),
      rawSnap({ expectedTotal: 1, items: [null] }),
      rawSnap({ expectedTotal: 1, items: [{}] }),
      rawSnap({ expectedTotal: 1, items: [{ ...row, id: 123 }] }),
      rawSnap({ expectedTotal: 1, items: [{ ...row, id: '  ' }] }),
      rawSnap({ expectedTotal: 2, items: [row, row] }),
      Object.create(rawSnap(empty)),
      { evidence: proto({ expectedTotal: 0 }, { ...noTotal, items: [] }), policy: { ...POLICY } },
      rawSnap(empty, proto({ maxAgeMs: POLICY.maxAgeMs }, noMaxAge)),
      rawSnap({ expectedTotal: 1, items: [proto({ id: 't-1' }, { decider: 'self', requestLabel: '判断待ち' })] }),
      rawSnap({ expectedTotal: 1, items: new Array<unknown>(1) }),
      rawSnap({ expectedTotal: 1, items: Object.setPrototypeOf(new Array<unknown>(1), proto(Array.prototype, { 0: row })) }),
    ];
    const { rerender } = render(<App decisionInbox={toDecisionInboxInput(null)} />);
    for (const raw of malformedCases) {
      rerender(<App decisionInbox={toDecisionInboxInput(raw)} />);
      expect(inboxText()).toContain('現在の件数は判定不可です。');
      expect(inboxText()).not.toContain(DECISION_INBOX_DISCONNECTED_LABEL);
      expect(inboxText()).not.toMatch(COUNT_RE);
    }
  });

  it('recovers after malformed and still rejects older observations', () => {
    const validRaw = rawSnap({
      expectedTotal: 3,
      items: [
        { id: 't-1', decider: 'self', requestLabel: '判断待ち', reason: 'urgent', start: '2026-12-12' },
        { id: 't-2', decider: 'self', requestLabel: '判断待ち' },
        { id: 't-3', decider: 'other', requestLabel: '判断待ち', classification: 'mine' },
      ],
    });
    const mapped = toDecisionInboxInput(validRaw);
    expect(Object.keys(mapped.evidence.items[0] ?? {})).toEqual(['id', 'classification']);

    const { rerender } = render(<App decisionInbox={mapped} />);
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    rerender(<App decisionInbox={toDecisionInboxInput({})} />);
    expect(inboxText()).toContain('現在の件数は判定不可です。');
    expect(inboxText()).not.toContain(DECISION_INBOX_DISCONNECTED_LABEL);
    expect(inboxText()).not.toMatch(COUNT_RE);
    rerender(<App decisionInbox={toDecisionInboxInput(validRaw)} />);
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    rerender(<App decisionInbox={toDecisionInboxInput(undefined)} />);
    rerender(<App decisionInbox={toDecisionInboxInput(rawSnap(
      { observedRevision: 'rev-0', observedAt: '2026-12-12T04:57:00Z', expectedTotal: 1, items: [{ id: 't-old', decider: 'self', requestLabel: '判断待ち' }] },
      { ...POLICY, expectedRevision: 'rev-0' },
    ))} />);
    expect(inboxText()).toContain('判定不可');
    expect(inboxText()).not.toMatch(COUNT_RE);
  });

  it('classifies mixed unknown or inherited optional fields and ignores forged classification', () => {
    const mixedRaw = rawSnap({
      expectedTotal: 8,
      items: [
        { id: 't-mine', decider: 'self', requestLabel: '判断待ち', classification: 'excluded' },
        { id: 't-no-dec', requestLabel: '判断待ち', classification: 'mine' },
        { id: 't-bad-dec', decider: 123, requestLabel: '判断待ち', classification: 'excluded' },
        Object.assign(Object.create({ decider: 'self' }), { id: 't-inh-dec', requestLabel: '判断待ち' }),
        { id: 't-id-only', classification: 'mine' },
        { id: 't-bad-req', decider: 'self', requestLabel: 42, classification: 'mine' },
        Object.assign(Object.create({ requestLabel: '判断待ち' }), { id: 't-inh-req', decider: 'self' }),
        { id: 't-excl', decider: 'other', requestLabel: '判断待ち', classification: 'mine' },
      ],
    });
    render(<App decisionInbox={toDecisionInboxInput(mixedRaw)} />);
    expect(inboxText()).toContain('未確認項目があるため、総数は判定不可です。');
    expect(inboxText()).toContain('確認済みの本人分：1 件');
    expect(inboxText()).toContain('判断者未確認 3 件・判断状態未確認 3 件');
    expect(inboxText()).not.toContain('本人の判断待ち');
  });

  it('bridges valid zero and preserves partial and failed raw snapshots', () => {
    const { rerender } = render(
      <App decisionInbox={toDecisionInboxInput(rawSnap({ expectedTotal: 0, items: [] }))} />,
    );
    expect(inboxText()).toContain('本人の判断待ち 0 件');
    rerender(<App decisionInbox={toDecisionInboxInput(rawSnap({
      coverage: 'partial', expectedTotal: 2, items: [{ id: 't-1', decider: 'self', requestLabel: '判断待ち' }],
    }))} />);
    expect(inboxText()).toContain('一部のみ取得できたため、全体の件数は判定不可です。');
    expect(inboxText()).not.toMatch(COUNT_RE);
    rerender(<App decisionInbox={toDecisionInboxInput(rawSnap({
      status: 'failed', coverage: 'unknown', observedAt: '', expectedTotal: 0, items: [],
    }))} />);
    expect(inboxText()).toContain('取得に失敗したため、件数は判定不可です。');
    expect(inboxText()).not.toMatch(COUNT_RE);
  });

  it('drops positive count on failure and input removal', () => {
    const { rerender } = render(
      <App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />,
    );
    expect(inboxText()).toContain('本人の判断待ち 2 件');

    const failed = { ...baseEvidence, status: 'failed' as const };
    rerender(<App decisionInbox={{ evidence: failed, policy: POLICY }} />);
    expect(inboxText()).toContain('取得に失敗したため、件数は判定不可です。');
    expect(inboxText()).not.toMatch(COUNT_RE);

    rerender(<App />);
    expect(inboxText()).toContain(DECISION_INBOX_DISCONNECTED_LABEL);
    expect(inboxText()).not.toMatch(COUNT_RE);
  });

  it('transitions exact zero at boundary to stale on clock advance', () => {
    const evidence: DecisionObservationEvidence = {
      ...baseEvidence,
      observedAt: '2026-12-12T04:55:00Z',
      expectedTotal: 2,
      items: [item('t-3', 'other', '判断待ち'), item('t-4', 'self', '判断済み')],
    };
    const { rerender } = render(
      <App decisionInbox={{ evidence, policy: POLICY }} />,
    );
    expect(inboxText()).toContain('本人の判断待ち 0 件');

    const policy = { ...POLICY, referenceUtc: '2026-12-12T05:00:01Z' };
    rerender(<App decisionInbox={{ evidence, policy }} />);
    expect(inboxText()).toContain('情報が古いため、現在の件数は判定不可です。');
    expect(inboxText()).toContain('2026-12-12T04:55:00Z');
    expect(inboxText()).not.toMatch(COUNT_RE);
  });

  it('treats total mismatch with empty items as unavailable, not zero', () => {
    const evidence: DecisionObservationEvidence = {
      ...baseEvidence,
      expectedTotal: 1,
      items: [],
    };
    render(<App decisionInbox={{ evidence, policy: POLICY }} />);
    expect(inboxText()).toMatch(/(?:全体の|現在の)件数は判定不可です。/);
    expect(inboxText()).not.toMatch(COUNT_RE);
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-01-01T00:00:00Z'));
  });
  afterEach(() => { vi.useRealTimers(); });

  const STALE_TEXT = '情報が古いため、現在の件数は判定不可です。';

  it.each([
    ['positive', baseEvidence, 180_000, '本人の判断待ち 2 件'],
    ['zero at boundary', { ...baseEvidence, observedAt: '2026-12-12T04:55:00Z',
      items: [item('t-3', 'other', '判断待ち'), item('t-4', 'self', '判断済み')] }, 0, '本人の判断待ち 0 件'],
    ['unconfirmed', { ...baseEvidence, expectedTotal: 1,
      items: [item('t-5', 'unknown', '判断待ち')] }, 180_000, '未確認項目があるため、総数は判定不可です。'],
  ] as const)('expires %s at maxAgeMs + 1ms without new props', (_, evidence, ttlMs, before) => {
    render(<App decisionInbox={{ evidence, policy: POLICY }} />);
    expect(inboxText()).toContain(before);
    if (ttlMs > 0) {
      act(() => { vi.advanceTimersByTime(ttlMs); });
      expect(inboxText()).toContain(before);
    }
    act(() => { vi.advanceTimersByTime(1); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(inboxText()).toContain(evidence.observedAt);
    expect(inboxText()).not.toMatch(COUNT_RE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['visibilitychange', () => document], ['pageshow', () => window], ['focus', () => window],
  ] as const)('expires on %s after suspended time without running timers', (eventName, getTarget) => {
    render(<App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />);
    vi.setSystemTime(Date.now() + 180_001);
    act(() => { getTarget().dispatchEvent(new Event(eventName)); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(inboxText()).toContain(baseEvidence.observedAt);
    expect(inboxText()).not.toMatch(COUNT_RE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not extend freshness on cloned rerender and cancels old timer on replacement', () => {
    const { rerender } = render(<App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />);
    act(() => { vi.advanceTimersByTime(100_000); });
    const cloned: DecisionInboxInput = {
      evidence: { ...baseEvidence, items: baseEvidence.items.map((x) => ({ ...x })) },
      policy: { ...POLICY },
    };
    rerender(<App decisionInbox={cloned} />);
    act(() => { vi.advanceTimersByTime(80_000); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    act(() => { vi.advanceTimersByTime(1); });
    expect(inboxText()).toContain(STALE_TEXT);
    rerender(<App decisionInbox={{
      evidence: { ...baseEvidence, observedRevision: 'rev-2' },
      policy: { ...POLICY, expectedRevision: 'rev-2' },
    }} />);
    act(() => { vi.advanceTimersByTime(100_000); });
    const rev3At = '2026-12-12T05:01:00Z';
    rerender(<App decisionInbox={{
      evidence: { ...baseEvidence, observedRevision: 'rev-3', observedAt: rev3At },
      policy: { ...POLICY, expectedRevision: 'rev-3', referenceUtc: '2026-12-12T05:01:40Z' },
    }} />);
    act(() => { vi.advanceTimersByTime(180_001); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    act(() => { vi.advanceTimersByTime(79_999); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    act(() => { vi.advanceTimersByTime(1); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(inboxText()).toContain(rev3At);
  });

  it('cleans up timers on future input and unmount, and handles bounded long delays', () => {
    const { rerender, unmount } = render(<App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />);
    expect(vi.getTimerCount()).toBe(1);
    rerender(<App decisionInbox={{ evidence: { ...baseEvidence, observedAt: '2026-12-12T05:01:00Z' }, policy: POLICY }} />);
    expect(inboxText()).toContain('現在の件数は判定不可です。');
    expect(vi.getTimerCount()).toBe(0);
    const longPolicy: DecisionCountPolicy = { ...POLICY, referenceUtc: baseEvidence.observedAt, maxAgeMs: 2_500_000_000 };
    rerender(<App decisionInbox={{ evidence: baseEvidence, policy: longPolicy }} />);
    expect(vi.getTimerCount()).toBe(1);
    act(() => { vi.advanceTimersByTime(2_147_483_647); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    act(() => { vi.advanceTimersByTime(352_516_353); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    act(() => { vi.advanceTimersByTime(1); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(vi.getTimerCount()).toBe(0);
    rerender(<App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('re-arms expiry from original receipt when maxAgeMs increases after expiry', () => {
    const { rerender } = render(<App decisionInbox={{ evidence: baseEvidence, policy: POLICY }} />);
    expect(inboxText()).toContain('本人の判断待ち 2 件');

    act(() => { vi.advanceTimersByTime(180_001); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(inboxText()).not.toMatch(COUNT_RE);
    expect(vi.getTimerCount()).toBe(0);

    act(() => { vi.advanceTimersByTime(60_000); });
    rerender(<App decisionInbox={{ evidence: baseEvidence, policy: { ...POLICY, maxAgeMs: 420_000 } }} />);
    expect(inboxText()).toContain('本人の判断待ち 2 件');
    expect(vi.getTimerCount()).toBe(1);

    act(() => { vi.advanceTimersByTime(59_999); });
    expect(inboxText()).toContain('本人の判断待ち 2 件');

    act(() => { vi.advanceTimersByTime(1); });
    expect(inboxText()).toContain(STALE_TEXT);
    expect(inboxText()).toContain(baseEvidence.observedAt);
    expect(inboxText()).not.toMatch(COUNT_RE);
    expect(vi.getTimerCount()).toBe(0);
  });

  const UNKNOWN_TEXT = '現在の件数は判定不可です。';
  const makeInbox = (
    rev: string, observedAt: string, items = baseEvidence.items,
    { scope = POLICY.expectedScope, referenceUtc = POLICY.referenceUtc, status = 'succeeded' }: {
      scope?: string; referenceUtc?: string; status?: DecisionObservationEvidence['status'];
    } = {},
  ): DecisionInboxInput => ({
    evidence: { ...baseEvidence, status, observedScope: scope, observedRevision: rev, observedAt, expectedTotal: items.length, items },
    policy: { ...POLICY, expectedScope: scope, expectedRevision: rev, referenceUtc },
  });
  const expectNoCount = (text = UNKNOWN_TEXT) => {
    expect(inboxText()).toContain(text);
    expect(inboxText()).not.toMatch(COUNT_RE);
    expect(vi.getTimerCount()).toBe(0);
  };
  const expectCount = (n: number) => {
    expect(inboxText()).toContain(`本人の判断待ち ${n} 件`);
    expect(vi.getTimerCount()).toBe(1);
  };

  it('blocks older fresh zero rollback across repeats, replay, and failure/invalid gaps', () => {
    const rev2 = makeInbox('rev-2', '2026-12-12T04:59:00Z');
    const olderZero = makeInbox('rev-1', '2026-12-12T04:58:00Z', []);
    const { rerender } = render(<App decisionInbox={rev2} />);
    expectCount(2);
    rerender(<App decisionInbox={makeInbox('rev-2', '2026-12-12T04:59:00Z', baseEvidence.items.map(({ id, classification }) => ({ classification, id })))} />);
    expectCount(2);
    for (const next of [olderZero, olderZero, rev2]) { rerender(<App decisionInbox={next} />); expectNoCount(); }
    rerender(<App decisionInbox={makeInbox('rev-3', '2026-12-12T05:00:00Z')} />);
    expectCount(2);
    rerender(<App decisionInbox={makeInbox('rev-3', '2026-12-12T05:00:00Z', baseEvidence.items, { status: 'failed' })} />);
    expectNoCount('取得に失敗したため、件数は判定不可です。');
    for (const next of [null as unknown as DecisionInboxInput, rev2]) { rerender(<App decisionInbox={next} />); expectNoCount(); }
  });

  it('rejects tied revisions and recovers with a lexically smaller revision that expires', () => {
    const rev9 = makeInbox('rev-9', '2026-12-12T04:59:00Z');
    const { rerender } = render(<App decisionInbox={rev9} />);
    expectCount(2);
    for (const next of [makeInbox('rev-99', '2026-12-12T04:59:00Z', [item('t-1', 'self', '判断待ち')]), rev9]) {
      rerender(<App decisionInbox={next} />);
      expectNoCount();
    }
    rerender(<App decisionInbox={makeInbox('rev-2', '2026-12-12T05:00:00Z', [item('t-3', 'self', '判断待ち')], { referenceUtc: '2026-12-12T05:01:00Z' })} />);
    expectCount(1);
    act(() => { vi.advanceTimersByTime(240_000); });
    expectCount(1);
    act(() => { vi.advanceTimersByTime(1); });
    expectNoCount(STALE_TEXT);
  });

  it.each([
    ['order', makeInbox('rev-5', '2026-12-12T04:58:00Z', [...baseEvidence.items].reverse())],
    ['classification on same IDs', makeInbox('rev-5', '2026-12-12T04:58:00Z', [item('t-1', 'self', '判断待ち'), item('t-2', 'other', '判断待ち')])],
    ['count', makeInbox('rev-5', '2026-12-12T04:58:00Z', [item('t-1', 'self', '判断待ち')])],
    ['observedAt', makeInbox('rev-5', '2026-12-12T04:59:00Z')],
  ])('rejects same-revision conflicting %s until a strictly newer revision', (_, conflict) => {
    const rev5 = makeInbox('rev-5', '2026-12-12T04:58:00Z');
    const { rerender } = render(<App decisionInbox={rev5} />);
    expectCount(2);
    for (const next of [conflict, rev5]) { rerender(<App decisionInbox={next} />); expectNoCount(); }
    rerender(<App decisionInbox={makeInbox('rev-1', '2026-12-12T04:59:30Z', [item('t-1', 'self', '判断待ち')])} />);
    expectCount(1);
  });

  it('starts fresh on new valid scope, disconnect, or omission', () => {
    const { rerender } = render(<App decisionInbox={makeInbox('rev-2', '2026-12-12T04:59:00Z')} />);
    expectCount(2);
    rerender(<App decisionInbox={makeInbox('rev-1', '2026-12-12T04:58:00Z', [item('t-9', 'self', '判断待ち')], { scope: 'workspace-other' })} />);
    expectCount(1);
    rerender(<App decisionInbox={makeInbox('rev-1', '2026-12-12T04:58:00Z', baseEvidence.items, { scope: 'workspace-other', status: 'disconnected' })} />);
    expectNoCount(DECISION_INBOX_DISCONNECTED_LABEL);
    rerender(<App decisionInbox={makeInbox('rev-1', '2026-12-12T04:57:00Z', baseEvidence.items, { scope: 'workspace-other' })} />);
    expectCount(2);
    rerender(<App decisionInbox={undefined} />);
    expectNoCount(DECISION_INBOX_DISCONNECTED_LABEL);
    rerender(<App decisionInbox={makeInbox('rev-1', '2026-12-12T04:56:00Z', [item('t-1', 'self', '判断待ち')], { scope: 'workspace-other' })} />);
    expectCount(1);
  });
});
