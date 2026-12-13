// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { parseBoardAgentIds, readBoard, waitForBoard } from '../boardReader';
import { parseBoard } from '../data';

const URL = 'https://example.com/board';
const task = (title: string, status: string) =>
  `<li class="task"><div class="task-title">${title}</div><span class="status"><i></i>${status}</span></li>`;
const card = (
  id = 'sample',
  count = 2,
  status = '待ち',
  tasks = `${task('作業 A', '進行中')}${task('作業 B', status)}`,
) =>
  `<article class="agent-card">
     <div class="agent-name">サンプル <span>（Example）</span></div>
     <div class="agent-role">調査 ・ 記録</div><span class="agent-badge">${id}</span>
     <section class="section"><h3 class="section-title">実施中 <em>${count}件</em></h3><ul>${tasks}</ul></section>
     <section class="section"><h3 class="section-title">これから <em>0件</em></h3><ul></ul></section>
   </article>`;
const page = ({
  count = 2,
  status = '待ち',
  updated = '2030-01-01 18:00 JST',
  cards = [card('sample', count, status)],
}: { count?: number; status?: string; updated?: string; cards?: readonly string[] } = {}) =>
  new DOMParser().parseFromString(
    `<span class="sched-item">朝 06:00</span><span class="sched-item">夜 18:00 ・ 現在</span>
     <strong id="lastUpdated">${updated}</strong>${cards.join('')}`,
    'text/html',
  );

describe('readBoard', () => {
  it('reads agents, statuses and the next scheduled update', () => {
    const board = readBoard(page(), URL);
    expect(parseBoard(board)).toEqual({
      version: 1,
      observedAt: '2030-01-01T18:00:00+09:00',
      nextUpdateAt: '2030-01-01T21:00:00.000Z',
      sourceUrl: URL,
      agents: [
        {
          id: 'sample',
          name: 'サンプル',
          product: 'Example',
          role: '調査・記録',
          current: [
            { title: '作業 A', status: 'active' },
            { title: '作業 B', status: 'waiting' },
          ],
          upcoming: [],
        },
      ],
    });
  });

  it('rejects a partly read list, an unknown status and an unreadable time', () => {
    expect(() => readBoard(page({ count: 3 }), URL)).toThrow('実施中の件数');
    expect(() => readBoard(page({ status: '保留' }), URL)).toThrow('保留');
    expect(() => readBoard(page({ updated: '不明' }), URL)).toThrow('最終更新');
    expect(() => readBoard(new DOMParser().parseFromString('', 'text/html'), URL)).toThrow();
  });
});

function clock() {
  let now = 1_000;
  return {
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
  };
}

describe('parseBoardAgentIds', () => {
  it('accepts unique nonblank rosters and explicit empty, failing closed otherwise', () => {
    expect(parseBoardAgentIds('["a","b"]')).toEqual(['a', 'b']);
    expect(parseBoardAgentIds('[]')).toEqual([]);
    for (const bad of [undefined, '', '  ', '{', '{}', '[1]', '[""]', '[" a "]', '["a","a"]']) {
      expect(() => parseBoardAgentIds(bad)).toThrow();
    }
  });
});

describe('waitForBoard', () => {
  it('returns once complete without rereading and polls until delayed cards/tasks finish', async () => {
    const first = vi.fn(() => page({ cards: [card('a'), card('b')] }));
    const { now, sleep } = clock();
    expect((await waitForBoard({ expectedAgentIds: ['a', 'b'], sourceUrl: URL, readSnapshot: first, now, sleep })).agents.map((a) => a.id)).toEqual(['a', 'b']);
    expect(first).toHaveBeenCalledTimes(1);

    const snaps = [page({ cards: [card('a')] }), page({ cards: [card('a'), card('b', 1, '待ち', '')] }), page({ cards: [card('a'), card('b')] })];
    const poll = vi.fn(() => snaps.shift()!);
    const c = clock();
    expect((await waitForBoard({ expectedAgentIds: ['a', 'b'], sourceUrl: URL, timeoutMs: 500, pollIntervalMs: 100, readSnapshot: poll, now: c.now, sleep: c.sleep })).agents.map((a) => a.id)).toEqual(['a', 'b']);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it('rejects incomplete, duplicate, wrong same-size rosters and late complete snapshots without leaking', async () => {
    const timeouts: number[] = [];
    const c1 = clock();
    await expect(waitForBoard({
      expectedAgentIds: ['a', 'b'], sourceUrl: URL, timeoutMs: 500, pollIntervalMs: 200,
      readSnapshot: (ms) => { timeouts.push(ms); return page({ cards: [card('a', 2, '秘密状態')] }); },
      now: c1.now, sleep: c1.sleep,
    })).rejects.toThrow(/^時間内にタスクボードを読み込めませんでした。$/);
    expect(timeouts).toEqual([500, 300, 100]);

    for (const cards of [[card('a'), card('a')], [card('a'), card('c')]]) {
      const c = clock();
      await expect(waitForBoard({
        expectedAgentIds: ['a', 'b'], sourceUrl: URL, timeoutMs: 200, pollIntervalMs: 100,
        readSnapshot: () => page({ cards }), now: c.now, sleep: c.sleep,
      })).rejects.toThrow(/^時間内にタスクボードを読み込めませんでした。$/);
    }

    const late = clock();
    await expect(waitForBoard({
      expectedAgentIds: ['a'], sourceUrl: URL, timeoutMs: 500, pollIntervalMs: 100,
      readSnapshot: () => { late.advance(501); return page({ cards: [card('a')] }); },
      now: late.now, sleep: late.sleep,
    })).rejects.toThrow(/^時間内にタスクボードを読み込めませんでした。$/);
  });

  it('distinguishes snapshot errors from retries and validates parseBoard, empty roster, and zero tasks', async () => {
    const failSnap = vi.fn(() => { throw new TypeError('secret https://private.example/x'); });
    const c0 = clock();
    await expect(waitForBoard({
      expectedAgentIds: ['a'], sourceUrl: URL, timeoutMs: 500, readSnapshot: failSnap, now: c0.now, sleep: c0.sleep,
    })).rejects.toThrow(/^タスクボードの取得に失敗しました。$/);
    expect(failSnap).toHaveBeenCalledTimes(1);

    const c1 = clock();
    expect((await waitForBoard({ expectedAgentIds: [], sourceUrl: URL, readSnapshot: () => page({ cards: [] }), now: c1.now, sleep: c1.sleep })).agents).toEqual([]);
    const c2 = clock();
    expect((await waitForBoard({ expectedAgentIds: ['a'], sourceUrl: URL, readSnapshot: () => page({ cards: [card('a', 0, '待ち', '')] }), now: c2.now, sleep: c2.sleep })).agents[0]).toMatchObject({ id: 'a', current: [], upcoming: [] });

    for (const [ids, doc, sourceUrl] of [
      [[], page({ cards: [], updated: '2030-99-99 99:99 JST' }), URL],
      [[], page({ cards: [card('a')] }), URL],
      [['a'], page({ cards: [card('a')] }), 'javascript:alert(1)'],
    ] as const) {
      const c = clock();
      await expect(waitForBoard({ expectedAgentIds: ids, sourceUrl, timeoutMs: 100, pollIntervalMs: 100, readSnapshot: () => doc, now: c.now, sleep: c.sleep })).rejects.toThrow(/^時間内にタスクボードを読み込めませんでした。$/);
    }

    const never = vi.fn(() => page({ cards: [] }));
    const c3 = clock();
    await expect(waitForBoard({ expectedAgentIds: ['a', 'a'], sourceUrl: URL, readSnapshot: never, now: c3.now, sleep: c3.sleep })).rejects.toThrow();
    expect(never).not.toHaveBeenCalled();
  });
});
