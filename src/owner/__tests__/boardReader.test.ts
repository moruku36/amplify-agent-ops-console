// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { readBoard } from '../boardReader';
import { parseBoard } from '../data';

const URL = 'https://example.com/board';
const task = (title: string, status: string) =>
  `<li class="task"><div class="task-title">${title}</div><span class="status"><i></i>${status}</span></li>`;
const page = ({ count = 2, status = '待ち', updated = '2030-01-01 18:00 JST' } = {}) =>
  new DOMParser().parseFromString(
    `<span class="sched-item">朝 06:00</span><span class="sched-item">夜 18:00 ・ 現在</span>
     <strong id="lastUpdated">${updated}</strong>
     <article class="agent-card">
       <div class="agent-name">サンプル <span>（Example）</span></div>
       <div class="agent-role">調査 ・ 記録</div><span class="agent-badge">sample</span>
       <section class="section"><h3 class="section-title">実施中 <em>${count}件</em></h3>
         <ul>${task('作業 A', '進行中')}${task('作業 B', status)}</ul></section>
       <section class="section"><h3 class="section-title">これから <em>0件</em></h3><ul></ul></section>
     </article>`,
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
