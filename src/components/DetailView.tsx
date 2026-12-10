import type { ReactNode, RefObject } from 'react';

import { DEFAULT_LOW_QUOTA_THRESHOLD } from '../domain/alerts';
import { DEMO_NOW, demoSnapshots } from '../domain/fixtures';
import { Badge } from './Badge';
import {
  sourceForDetail,
  type DetailEntity,
  type DetailOrigin,
  type ListTab,
} from '../ui/model';
import {
  AGENT_LABELS,
  CATEGORY_LABELS,
  detailCategoryLabel,
  detailTitle,
  formatAge,
  formatJst,
  formatNumber,
  formatUtc,
  freshnessLabel,
  limitText,
  QUOTA_LEVEL_LABELS,
  QUOTA_LEVEL_TONES,
  quotaJudgementText,
  quotaLevel,
  quotaPaceText,
  ratioText,
  remainingText,
  SOURCE_LABELS,
  STATUS_UPDATE_LABELS,
  STATUS_UPDATE_TONES,
  TASK_STATUS_LABELS,
  TASK_STATUS_TONES,
  thresholdText,
  TAB_LABELS,
} from '../ui/presentation';

type DetailViewProps = {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly detail: DetailEntity;
  readonly origin: DetailOrigin;
  readonly read: boolean;
  readonly onBack: () => void;
  readonly onToggleRead: (read: boolean) => void;
  readonly onOpenList: (tab: ListTab) => void;
};

type Fact = {
  readonly label: string;
  readonly value: ReactNode;
};

function Facts({ rows }: { readonly rows: readonly Fact[] }) {
  return (
    <dl className="facts">
      {rows.map((row, index) => (
        <div className="facts__row" key={`${row.label}:${index}`}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function originLabel(origin: DetailOrigin): string {
  if (origin === 'home') return 'ホーム';
  if (origin === 'status') return '状態共有一覧';
  return `${TAB_LABELS[origin]}一覧`;
}

export function DetailView({
  headingRef,
  detail,
  origin,
  read,
  onBack,
  onToggleRead,
  onOpenList,
}: DetailViewProps) {
  const source = sourceForDetail(detail);
  const categoryTab: ListTab = source;
  const sourceObservedAt = demoSnapshots[source].observedAt;
  const freshness = freshnessLabel(source, sourceObservedAt);
  const sourceRef =
    detail.kind === 'task'
      ? detail.task.sourceRef
      : detail.kind === 'status'
        ? detail.status.sourceRef
        : undefined;

  let facts: readonly Fact[];
  if (detail.kind === 'task') {
    const task = detail.task;
    const overdue =
      task.status === 'needs_review' &&
      task.dueAt !== undefined &&
      Date.parse(task.dueAt) < Date.parse(DEMO_NOW);
    const judgement =
      task.status !== 'needs_review'
        ? '要確認ではありません。'
        : overdue
          ? '期限を過ぎた要確認です。承認または返答が必要です。'
          : '承認または返答の判断待ちです。';

    facts = [
      { label: '担当', value: AGENT_LABELS[task.agentRole] },
      {
        label: '状態',
        value: (
          <Badge tone={TASK_STATUS_TONES[task.status]}>
            {TASK_STATUS_LABELS[task.status]}
          </Badge>
        ),
      },
      {
        label: '更新',
        value: (
          <time dateTime={task.updatedAt}>{formatJst(task.updatedAt)}</time>
        ),
      },
      {
        label: '期限',
        value:
          task.dueAt === undefined ? (
            '設定なし'
          ) : (
            <time dateTime={task.dueAt}>{formatJst(task.dueAt)}</time>
          ),
      },
      { label: '判定', value: judgement },
    ];
  } else if (detail.kind === 'quota') {
    const quota = detail.quota;
    const level = quotaLevel(quota);
    facts = [
      { label: 'サービス', value: quota.service },
      { label: '期間', value: quota.scope },
      { label: '単位', value: quota.unit },
      {
        label: '残高',
        value:
          quota.remaining === null ? (
            <span className="unknown-value">
              不明 <span className="hint">（0ではありません）</span>
            </span>
          ) : (
            `${formatNumber(quota.remaining)} ${quota.unit}`
          ),
      },
      {
        label: '上限',
        value:
          quota.limit === undefined
            ? '不明'
            : `${formatNumber(quota.limit)} ${quota.unit}`,
      },
      {
        label: '割合',
        value: quota.remaining === null ? '算出不可' : ratioText(quota),
      },
      {
        label: '状態',
        value: (
          <Badge
            tone={quota.remaining === 0 ? 'danger' : QUOTA_LEVEL_TONES[level]}
          >
            {QUOTA_LEVEL_LABELS[level]}
          </Badge>
        ),
      },
      {
        label: '判定',
        value: (
          <>
            {quotaJudgementText(quota)}
            <span className="hint">
              しきい値: {thresholdText(DEFAULT_LOW_QUOTA_THRESHOLD)}
            </span>
          </>
        ),
      },
      {
        label: '観測',
        value: (
          <time dateTime={quota.observedAt}>{formatJst(quota.observedAt)}</time>
        ),
      },
      {
        label: 'リセット',
        value:
          quota.resetAt === undefined ? (
            '設定なし'
          ) : (
            <time dateTime={quota.resetAt}>{formatJst(quota.resetAt)}</time>
          ),
      },
      {
        label: '前回の観測',
        value:
          quota.previous === undefined ? (
            '比較できる前回値なし'
          ) : (
            <>
              {formatNumber(quota.previous.remaining)} {quota.unit}
              <span className="hint">
                <time dateTime={quota.previous.observedAt}>
                  {formatJst(quota.previous.observedAt)}
                </time>
              </span>
            </>
          ),
      },
      { label: '消費ペース', value: quotaPaceText(quota) },
    ];
  } else {
    const status = detail.status;
    facts = [
      { label: '担当', value: AGENT_LABELS[status.agentRole] },
      {
        label: '共有の状態',
        value: (
          <Badge tone={STATUS_UPDATE_TONES[status.status]}>
            {STATUS_UPDATE_LABELS[status.status]}
          </Badge>
        ),
      },
      {
        label: '公開',
        value: (
          <time dateTime={status.publishedAt}>
            {formatJst(status.publishedAt)}
          </time>
        ),
      },
      {
        label: '既読',
        value: (
          <Badge tone={read ? 'neutral' : 'info'}>
            {read ? '既読' : '未読'}
          </Badge>
        ),
      },
    ];
  }

  return (
    <div className="detail">
      <div className="detail-nav">
        <button type="button" className="button button--quiet" onClick={onBack}>
          ← {originLabel(origin)}に戻る
        </button>
        <button
          type="button"
          className="button button--quiet"
          onClick={() => onOpenList(categoryTab)}
        >
          {CATEGORY_LABELS[categoryTab]}一覧を見る
        </button>
      </div>

      <div className="detail-heading">
        <div className="badge-group">
          <Badge tone="neutral">{detailCategoryLabel(detail)}</Badge>
          <Badge tone={freshness.tone}>
            {freshness.text}（{freshness.description}）
          </Badge>
        </div>
        <h1 ref={headingRef} tabIndex={-1}>
          {detailTitle(detail)}
        </h1>
      </div>

      <section className="detail-card" aria-labelledby="detail-facts-title">
        <h2 id="detail-facts-title">概要</h2>
        <Facts rows={facts} />
      </section>

      {detail.kind === 'status' ? (
        <section className="detail-card" aria-labelledby="detail-action-title">
          <h2 id="detail-action-title">この共有の既読状態</h2>
          <p>
            既読状態はこの画面の中だけで保持します。元の共有や外部サービスは変更しません。
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => onToggleRead(!read)}
          >
            {read ? '未読に戻す' : '既読にする'}
          </button>
        </section>
      ) : null}

      <section className="detail-card" aria-labelledby="detail-source-title">
        <h2 id="detail-source-title">出典と鮮度</h2>
        <Facts
          rows={[
            { label: '取込元', value: SOURCE_LABELS[source] },
            {
              label: '最終観測',
              value: (
                <>
                  <time dateTime={sourceObservedAt}>
                    {formatJst(sourceObservedAt)}
                  </time>
                  <span className="hint">
                    {formatUtc(sourceObservedAt)} / デモ時刻から
                    {formatAge(sourceObservedAt)}
                  </span>
                </>
              ),
            },
            {
              label: '鮮度',
              value: (
                <>
                  <Badge tone={freshness.tone}>
                    {freshness.text}（{freshness.description}）
                  </Badge>
                  <span className="hint">
                    取込元の最終観測に対する判定です。
                  </span>
                </>
              ),
            },
            {
              label: '参照元',
              value:
                sourceRef === undefined ? (
                  '参照元の指定なし'
                ) : (
                  <>
                    <code className="source-ref">{sourceRef}</code>
                    <span className="hint">
                      架空のデモ用URLです。外部へは接続しません。
                    </span>
                  </>
                ),
            },
          ]}
        />
        <p className="detail-note">
          この画面は架空データだけを表示します。元サービスへの接続、データの取込・保存・書き戻しは行いません。
        </p>
      </section>
    </div>
  );
}
