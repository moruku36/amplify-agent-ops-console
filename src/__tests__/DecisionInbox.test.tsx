// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { HomeView } from '../components/HomeView';
import {
  classifyDecisionFields, DECISION_INBOX_DISCONNECTED_LABEL,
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
});
