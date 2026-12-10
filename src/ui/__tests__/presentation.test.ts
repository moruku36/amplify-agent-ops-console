import { describe, expect, it } from 'vitest';

import { buildAttentionQueue } from '../../domain/alerts';
import {
  DEMO_NOW,
  demoOwnerId,
  demoQuotasSnapshot,
  demoReadMarks,
  demoStatusSnapshot,
  demoTasksSnapshot,
} from '../../domain/fixtures';
import {
  attentionBadge,
  attentionMeta,
  attentionReason,
  attentionTopLine,
  detailCategoryLabel,
  detailTitle,
  formatAge,
  formatJst,
  formatUtc,
  freshnessLabel,
  limitText,
  quotaJudgementText,
  quotaPaceText,
  ratioText,
  remainingText,
  thresholdText,
} from '../presentation';

function quotaById(id: string) {
  const quota = demoQuotasSnapshot.items.find((item) => item.id === id);
  if (quota === undefined) throw new Error(`Missing fixture: ${id}`);
  return quota;
}

const attention = buildAttentionQueue({
  tasks: demoTasksSnapshot.items,
  quotas: demoQuotasSnapshot.items,
  statuses: demoStatusSnapshot.items,
  now: DEMO_NOW,
  ownerId: demoOwnerId,
  readMarks: demoReadMarks,
});

function itemByKind(kind: (typeof attention)[number]['kind']) {
  const item = attention.find((entry) => entry.kind === kind);
  if (item === undefined) throw new Error(`Missing attention kind: ${kind}`);
  return item;
}

function itemById(id: string) {
  const item = attention.find((entry) => entry.id === id);
  if (item === undefined) throw new Error(`Missing attention item: ${id}`);
  return item;
}

describe('time and number formatting', () => {
  it('formats absolute times in JST with an explicit timezone', () => {
    expect(formatJst('2026-01-06T09:00:00.000Z')).toBe(
      '2026/01/06 18:00 JST',
    );
    expect(formatUtc('2026-01-06T09:00:00.000Z')).toBe('2026-01-06 09:00 UTC');
    expect(formatJst('invalid')).toBe('時刻不明');
  });

  it('formats deterministic ages against the demo clock', () => {
    expect(formatAge('2026-12-10T08:59:30.000Z')).toBe('1分未満');
    expect(formatAge('2026-12-10T08:40:00.000Z')).toBe('20分前');
    expect(formatAge('2026-12-09T23:30:00.000Z')).toBe('9時間前');
    expect(formatAge('2026-12-09T09:00:00.000Z')).toBe('1日前');
    expect(formatAge('2026-12-10T10:00:00.000Z')).toBe('デモ時刻より後');
  });
});

describe('freshness labels', () => {
  it('labels the demo sources as fresh within their thresholds', () => {
    expect(freshnessLabel('status', '2026-12-10T08:40:00.000Z')).toEqual({
      state: 'fresh',
      text: '新鮮',
      description: '8時間以内',
      tone: 'success',
    });
    expect(freshnessLabel('tasks', '2026-12-10T08:50:00.000Z')).toEqual({
      state: 'fresh',
      text: '新鮮',
      description: '36時間以内',
      tone: 'success',
    });
  });

  it('marks an observation past the threshold as stale', () => {
    expect(freshnessLabel('status', '2026-12-09T23:59:59.999Z')).toMatchObject({
      state: 'stale',
      text: '古い',
      description: '8時間超',
      tone: 'danger',
    });
  });
});

describe('quota presentation', () => {
  it('keeps unknown visually distinct from zero', () => {
    const unknown = quotaById('quota-demo-unknown');
    const zero = quotaById('quota-demo-zero');
    expect(remainingText(unknown)).toBe('不明');
    expect(remainingText(zero)).toBe('0');
    expect(ratioText(unknown)).toBe('算出不可');
    expect(ratioText(zero)).toBe('0%');
    expect(quotaJudgementText(unknown)).toContain('0ではありません');
    expect(quotaJudgementText(zero)).toContain('残高が0');
  });

  it('describes the 20% boundary and limits', () => {
    const low = quotaById('quota-demo-low');
    expect(ratioText(low)).toBe('20%');
    expect(limitText(low)).toBe('上限 100 requests');
    expect(thresholdText({ kind: 'percent', percent: 20 })).toBe(
      '上限の20%以下',
    );
    expect(thresholdText({ kind: 'absolute', remaining: 5 })).toBe(
      '残量5以下',
    );
    expect(quotaJudgementText(low)).toContain('上限の20%以下');
  });

  it('calculates and explains quota pace from two samples', () => {
    expect(quotaPaceText(quotaById('quota-demo-low'))).toBe(
      '4時間で20 requestsを消費（1時間あたり5 requests）',
    );
    expect(quotaPaceText(quotaById('quota-demo-zero'))).toContain(
      '比較できる前回値がありません',
    );
    expect(quotaPaceText(quotaById('quota-demo-unknown'))).toContain(
      '残高が不明',
    );
  });
});

describe('attention presentation', () => {
  it('labels and explains overdue and review tasks', () => {
    const overdue = itemByKind('task_overdue');
    expect(attentionBadge(overdue)).toEqual({
      text: '期限超過',
      tone: 'danger',
    });
    expect(attentionTopLine(overdue)).toBe('本番反映の承認を確認する');
    expect(attentionMeta(overdue)).toBe('開発・運用 · 要確認');
    expect(attentionReason(overdue)).toContain('期限');
    expect(attentionReason(overdue)).toContain('を過ぎています');
  });

  it('explains low, zero, and unknown quotas without conflating them', () => {
    const low = itemById('quota-demo-low');
    const zero = itemById('quota-demo-zero');
    const unknown = itemByKind('quota_unknown');

    expect(attentionBadge(low)).toMatchObject({ text: '残高低下' });
    expect(attentionTopLine(low)).toBe('Demo LLM 残り20 requests');
    expect(attentionReason(low)).toBe('残り20%です。');
    expect(attentionTopLine(zero)).toBe('Demo Search 残高0');
    expect(attentionTopLine(unknown)).toBe('Demo Vision 残高不明');
    expect(attentionReason(unknown)).toBe('残高が不明です。0ではありません。');
  });

  it('labels unread shares with their publication time', () => {
    const unread = itemByKind('status_unread');
    expect(attentionBadge(unread)).toEqual({ text: '未読', tone: 'info' });
    expect(attentionReason(unread)).toBe(
      '未読です。公開 2026/12/10 17:40 JST',
    );
  });
});

describe('detail titles', () => {
  it('provides a distinct heading for each detail kind', () => {
    const task = demoTasksSnapshot.items[0];
    const quota = quotaById('quota-demo-low');
    const status = demoStatusSnapshot.items[0];
    if (task === undefined || status === undefined) throw new Error('Missing fixture');

    expect(detailTitle({ kind: 'task', task })).toBe(task.title);
    expect(detailTitle({ kind: 'quota', quota })).toBe('Demo LLM の残高');
    expect(detailTitle({ kind: 'status', status })).toBe(status.summary);
    expect(detailCategoryLabel({ kind: 'task', task })).toBe('タスク');
    expect(detailCategoryLabel({ kind: 'quota', quota })).toBe('残高');
    expect(detailCategoryLabel({ kind: 'status', status })).toBe('状態共有');
  });
});
