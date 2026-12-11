import { DECISION_INBOX_DISCONNECTED_LABEL } from '../ui/decisionInbox';
import type { RefObject } from 'react';

import type { AttentionItem } from '../domain/alerts';
import { Badge } from './Badge';
import {
  detailTargetForAttention,
  type AttentionGroups,
  type DetailTarget,
  type ListTab,
} from '../ui/model';
import {
  attentionBadge,
  attentionMeta,
  attentionReason,
  attentionTopLine,
  formatJst,
} from '../ui/presentation';

type HomeViewProps = {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly items: readonly AttentionItem[];
  readonly groups: AttentionGroups;
  readonly onOpenDetail: (target: DetailTarget) => void;
};

const CARDS: readonly {
  readonly tab: ListTab;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    tab: 'tasks',
    label: '要確認のタスク',
    hint: '承認・返答・作業再開の判断',
  },
  {
    tab: 'quotas',
    label: '残高',
    hint: '低下または不明な残高',
  },
  {
    tab: 'status',
    label: '未読の状態共有',
    hint: 'まだ確認していない共有',
  },
];

export function HomeView({
  headingRef,
  items,
  groups,
  onOpenDetail,
}: HomeViewProps) {
  return (
    <>
      <div className="overview">
        <p className="eyebrow">架空データのデモ</p>
        <h1 ref={headingRef} tabIndex={-1}>
          いま確認すること
        </h1>
        <section aria-labelledby="decision-inbox-heading">
          <h2 id="decision-inbox-heading">私の判断待ち</h2>
          <p role="status">{DECISION_INBOX_DISCONNECTED_LABEL}</p>
          <p>読み取り専用のローカルプレビューのため未接続です。下に続く既存のデモデータとは区別して表示しています。</p>
        </section>
        <p className="overview__status">
          {items.length === 0 ? '確認項目はありません' : `要確認 ${items.length}件`}
        </p>
        <p className="overview__description">
          判断が必要な項目だけを、優先度の高い順に並べています。カードまたは確認キューから詳細を開けます。
        </p>
        <p className="overview__counts" aria-label="カテゴリ別の件数">
          <span className="overview__count">タスク {groups.tasks.length}</span>
          <span className="overview__count">残高 {groups.quotas.length}</span>
          <span className="overview__count">共有 {groups.status.length}</span>
        </p>
      </div>

      <section className="home-section" aria-labelledby="priority-title">
        <div className="section-intro">
          <h2 id="priority-title">3つの確認カテゴリ</h2>
          <p>カードを選ぶと、そのカテゴリで最も優先度の高い項目の詳細を開きます。</p>
        </div>
        <ul className="priority-grid" role="list">
          {CARDS.map((card) => {
            const categoryItems = groups[card.tab];
            const top = categoryItems[0];
            const count = categoryItems.length;
            const label =
              top === undefined
                ? `${card.label}、0件。確認項目はありません。`
                : `${card.label}、${count}件。${attentionTopLine(
                    top,
                  )}。詳細を開く`;

            return (
              <li className="priority-card" key={card.tab}>
                <button
                  type="button"
                  className={`priority-card__button priority-card__button--${card.tab}`}
                  aria-label={label}
                  disabled={top === undefined}
                  onClick={() => {
                    if (top !== undefined) {
                      onOpenDetail(detailTargetForAttention(top));
                    }
                  }}
                >
                  <span className="priority-card__label">{card.label}</span>
                  <span className="priority-card__count">
                    <strong>{count}</strong>
                    <span>件</span>
                  </span>
                  <span className="priority-card__top">
                    {top === undefined ? '確認項目はありません' : attentionTopLine(top)}
                  </span>
                  <span className="priority-card__meta">
                    {top === undefined ? card.hint : attentionMeta(top)}
                  </span>
                  <span className="priority-card__action" aria-hidden="true">
                    {top === undefined ? '対応不要' : '詳細を開く →'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="home-section" aria-labelledby="queue-title">
        <div className="section-intro">
          <h2 id="queue-title">確認キュー</h2>
          <p>期限超過、その他の要確認、低残高、不明な残高、未読共有の順です。</p>
        </div>

        {items.length === 0 ? (
          <p className="empty-state">いま対応が必要な項目はありません。</p>
        ) : (
          <ol className="attention-list">
            {items.map((item) => {
              const badge = attentionBadge(item);
              return (
                <li key={`${item.kind}:${item.id}`}>
                  <button
                    type="button"
                    className={`attention-row attention-row--${item.kind}`}
                    aria-label={`${badge.text}。${attentionTopLine(
                      item,
                    )}。${attentionReason(item)}詳細を開く`}
                    onClick={() =>
                      onOpenDetail(detailTargetForAttention(item))
                    }
                  >
                    <span className="row-top">
                      <Badge tone={badge.tone}>{badge.text}</Badge>
                      <span className="row-time">
                        <time dateTime={item.timestamp}>
                          {formatJst(item.timestamp)}
                        </time>
                      </span>
                    </span>
                    <span className="row-headline">
                      {attentionTopLine(item)}
                    </span>
                    <span className="row-meta">{attentionMeta(item)}</span>
                    <span className="row-reason">{attentionReason(item)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
