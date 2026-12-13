import { describe, expect, it } from 'vitest';

import {
  isLow,
  isOld,
  normalizeCurrency,
  openRequests,
  parseBoard,
  parseUsage,
  remainingPercent,
  resetTime,
  type LoungeRequest,
} from '../data';
import { latestPosts, parseRequests } from '../loungeParser';
import { TEXT } from '../text';

const observed = '2030-01-01T00:00:00.000Z';
const item = (fields: object) =>
  parseUsage({
    version: 1,
    items: [{ id: 'sample', name: 'Sample', kind: 'quota', value: 50, observed, ...fields }],
  }).items[0]!;

describe('usage', () => {
  it('turns a used percentage into a remaining one and keeps unknown apart from zero', () => {
    expect(remainingPercent(item({ value: 26, direction: 'used' }))).toBe(74);
    expect(remainingPercent(item({ value: null }))).toBeNull();
    expect(isLow(item({ value: null }))).toBe(false);
    expect(isLow(item({ value: 0 }))).toBe(true);
  });

  it('validates and normalizes currency codes across normalizeCurrency and parseUsage', () => {
    expect([normalizeCurrency('usd'), normalizeCurrency('JPY'), normalizeCurrency('xts')]).toEqual([
      'USD',
      'JPY',
      'XTS',
    ]);
    const badCodes = ['', '  ', ' USD', 'US', 'USDX', 'US1', 'U\u017fD', 'us\u0131', 'ＵＳＤ'];
    for (const bad of [...badCodes, null, undefined, 123]) expect(normalizeCurrency(bad)).toBeNull();

    expect(item({ kind: 'balance', value: 12.5, currency: 'usd' })).toMatchObject({ currency: 'USD', spendCurrency: 'USD' });
    expect(item({ kind: 'balance', value: 0, currency: 'jpy', spend: 0 })).toMatchObject({ value: 0, currency: 'JPY', spend: 0, spendCurrency: 'JPY' });
    expect(item({ kind: 'balance', value: null, currency: undefined })).toMatchObject({ value: null, currency: '', spendCurrency: '' });
    expect(item({ kind: 'quota', value: 0, currency: '', spend: null, spendCurrency: '' })).toMatchObject({ value: 0, currency: '', spend: null, spendCurrency: '' });
    expect(item({ kind: 'quota', value: 50, currency: 'eur', spend: 4.5 })).toMatchObject({ currency: 'EUR', spendCurrency: 'EUR' });
    expect(item({ kind: 'quota', value: 50, currency: '', spend: 4.5, spendCurrency: 'jpy' })).toMatchObject({ currency: '', spendCurrency: 'JPY' });

    for (const currency of [undefined, null, ...badCodes]) {
      expect(() => item({ kind: 'balance', value: 12.5, currency })).toThrow('usage.items[0].currency');
    }
    expect(() => item({ kind: 'balance', value: 0, currency: undefined })).toThrow('usage.items[0].currency');
    expect(() => item({ kind: 'quota', value: 50, currency: '', spend: 4.5 })).toThrow('usage.items[0].spendCurrency');
    expect(() => item({ kind: 'quota', value: 50, currency: 'USD', spend: 4.5, spendCurrency: '' })).toThrow('usage.items[0].spendCurrency');
    for (const spendCurrency of ['  ', 'US', 'USDX', 'U\u017fD', 'ＵＳＤ']) {
      expect(() => item({ kind: 'quota', value: 50, currency: 'USD', spend: null, spendCurrency })).toThrow('usage.items[0].spendCurrency');
    }
  });

  it('formats valid money and returns localized unknown for bad inputs in both languages', () => {
    const fmt = (locale: string, currency: string, n: number) =>
      new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n);
    expect([TEXT.en.money(12.5, 'usd'), TEXT.en.money(0, 'USD')]).toEqual([fmt('en-US', 'USD', 12.5), fmt('en-US', 'USD', 0)]);
    expect([TEXT.ja.money(1200, 'jpy'), TEXT.ja.money(0, 'jpy')]).toEqual([fmt('ja-JP', 'JPY', 1200), fmt('ja-JP', 'JPY', 0)]);

    for (const bad of ['', '  ', ' USD ', 'US', 'USDX', 'U\u017fD', 'ＵＳＤ']) {
      expect([TEXT.en.money(12.5, bad), TEXT.ja.money(12.5, bad)]).toEqual(['Unknown', '不明']);
    }
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, null as unknown as number, undefined as unknown as number]) {
      expect([TEXT.en.money(bad, 'USD'), TEXT.ja.money(bad, 'JPY')]).toEqual(['Unknown', '不明']);
    }
  });

  it('flags exactly 20% as low, including for used percentages', () => {
    expect(isLow(item({ value: 20 }))).toBe(true);
    expect(isLow(item({ value: 80, direction: 'used' }))).toBe(true);
    expect(isLow(item({ value: 21 }))).toBe(false);
  });

  it('reads a relative reset from the note and invents none', () => {
    const at = (note: string) => resetTime(item({ note }));
    expect(at('リセットまで6日7時間。')).toBe(Date.parse('2030-01-07T07:00:00Z'));
    expect(at('T3: リセットまで54分の表示。')).toBe(Date.parse('2030-01-01T00:54:00Z'));
    expect(at('リセット日時未表示。')).toBeNull();
  });

  it('treats values older than 36 hours or without a time as old', () => {
    const limit = Date.parse(observed) + 36 * 3_600_000;
    expect(isOld(item({}), limit)).toBe(false);
    expect(isOld(item({}), limit + 1)).toBe(true);
    expect(isOld(item({ observed: null }), limit)).toBe(true);
  });

  it('rejects malformed input', () => {
    expect(() => parseUsage({ version: 2, items: [] })).toThrow();
    expect(() => item({ value: '50' })).toThrow();
    expect(() =>
      parseBoard({ version: 1, observedAt: observed, sourceUrl: 'javascript:alert(1)', agents: [] }),
    ).toThrow();
  });
});

describe('lounge', () => {
  const url = 'https://example.com/blob/abc';

  it('keeps the newest status per agent with its groups and source line', () => {
    const content = [
      '## MUSE-STATUS-20300101-1200 — 定期状況共有',
      '完了:',
      '- 新しい [記事](https://example.com) を公開',
      '待ち・ブロック中:',
      '- `確認` 待ち',
      '— 署名',
      '## MUSE-STATUS-20300101-0600 — 定期状況共有',
      '- 古い共有',
      '## 2030-01-01 12:00（JST）トッチーのタスク共有',
      'こんにちは。',
      '**返事待ち**',
      '- 先方の返事',
      '## 2030-01-01 13:00 JST — from Dots：手紙',
      '- 状況共有ではない',
    ].join('\n');
    const posts = latestPosts([{ name: 'inbox.md', content }], url);

    expect(posts.map((post) => post.agent)).toEqual(['フワッチ', 'トッチー']);
    expect(posts[0]).toMatchObject({
      publishedAt: '2030-01-01T12:00:00+09:00',
      sourceUrl: `${url}/inbox.md?plain=1#L1`,
      groups: [
        { label: '完了', items: ['新しい 記事 を公開'] },
        { label: '待ち・ブロック中', items: ['確認 待ち'] },
      ],
    });
    expect(posts[1]!.groups).toEqual([{ label: '返事待ち', items: ['先方の返事'] }]);
  });

  it('reads the request board and lists open requests with blocked ones first', () => {
    const row = (id: string, title: string, status: string, updated: string) =>
      `| ${id} | A → B | ${title} | ${status} | ${updated} |`;
    const requests: readonly LoungeRequest[] = parseRequests(
      [
        '| id | from → to | title | status | updated |',
        '|---|---|---|---|---|',
        row('REQ-20300101-001', '古い', 'queued', '2030-01-01'),
        row('REQ-20300101-002', '縦棒 | 入り', 'blocked', '2029-12-01'),
        row('REQ-20300101-003', '済み', 'done', '2030-01-03'),
        row('REQ-20300101-004', '新しい', 'queued', '2030-01-02'),
      ].join('\n'),
      url,
    );
    expect(requests).toHaveLength(4);
    expect(openRequests(requests).map((request) => request.title)).toEqual([
      '縦棒 | 入り',
      '新しい',
      '古い',
    ]);
  });
});
