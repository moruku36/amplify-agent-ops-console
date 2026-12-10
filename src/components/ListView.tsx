import type { RefObject } from 'react';

import type { QuotaLevel } from '../domain/alerts';
import type {
  AgentRole,
  Quota,
  ReadMark,
  StatusUpdate,
  StatusUpdateStatus,
  Task,
  TaskStatus,
} from '../domain/types';
import { Badge } from './Badge';
import {
  filterQuotas,
  filterStatuses,
  filterTasks,
  hasActiveFilters,
  isStatusRead,
  type AgentFilter,
  type DetailTarget,
  type Filters,
  type ListTab,
  type QuotaStateFilter,
  type ReadFilter,
  type StatusStateFilter,
  type TaskStatusFilter,
} from '../ui/model';
import {
  AGENT_LABELS,
  formatJst,
  limitText,
  QUOTA_LEVEL_LABELS,
  QUOTA_LEVEL_TONES,
  quotaLevel,
  ratioText,
  remainingText,
  STATUS_UPDATE_LABELS,
  STATUS_UPDATE_TONES,
  TASK_STATUS_LABELS,
  TASK_STATUS_TONES,
} from '../ui/presentation';

type ListViewProps = {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly tab: ListTab;
  readonly tasks: readonly Task[];
  readonly quotas: readonly Quota[];
  readonly statuses: readonly StatusUpdate[];
  readonly readMarks: readonly ReadMark[];
  readonly filters: Filters;
  readonly onFilter: (filters: Partial<Filters>) => void;
  readonly onClearFilters: () => void;
  readonly onOpenDetail: (target: DetailTarget) => void;
};

const HEADINGS: Readonly<Record<ListTab, { title: string; description: string }>> =
  {
    tasks: {
      title: 'タスク',
      description: '担当と状態で絞り込み、詳細を確認できます。',
    },
    quotas: {
      title: '残高',
      description: 'サービスごとの残高、割合、消費ペースを確認できます。',
    },
    status: {
      title: '状態共有',
      description: '担当・状態・既読で絞り込み、既読と未読を切り替えられます。',
    },
  };

const AGENT_OPTIONS: readonly { value: AgentFilter; label: string }[] = [
  { value: 'all', label: 'すべての担当' },
  ...(
    Object.entries(AGENT_LABELS) as readonly [AgentRole, string][]
  ).map(([value, label]) => ({ value, label })),
];

const TASK_STATUS_OPTIONS: readonly { value: TaskStatusFilter; label: string }[] =
  [
    { value: 'all', label: 'すべての状態' },
    ...(
      Object.entries(TASK_STATUS_LABELS) as readonly [TaskStatus, string][]
    ).map(([value, label]) => ({ value, label })),
  ];

const STATUS_OPTIONS: readonly {
  value: StatusStateFilter;
  label: string;
}[] = [
  { value: 'all', label: 'すべての状態' },
  ...(
    Object.entries(STATUS_UPDATE_LABELS) as readonly [
      StatusUpdateStatus,
      string,
    ][]
  ).map(([value, label]) => ({ value, label })),
];

const QUOTA_OPTIONS: readonly { value: QuotaStateFilter; label: string }[] = [
  { value: 'all', label: 'すべての残高' },
  ...(
    Object.entries(QUOTA_LEVEL_LABELS) as readonly [QuotaLevel, string][]
  ).map(([value, label]) => ({ value, label })),
];

const READ_OPTIONS: readonly { value: ReadFilter; label: string }[] = [
  { value: 'all', label: '既読と未読' },
  { value: 'unread', label: '未読のみ' },
  { value: 'read', label: '既読のみ' },
];

type FilterFieldProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
};

function FilterField({
  id,
  label,
  value,
  options,
  onChange,
}: FilterFieldProps) {
  return (
    <div className="filter-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option value={option.value} key={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TaskList({
  tasks,
  onOpenDetail,
}: {
  readonly tasks: readonly Task[];
  readonly onOpenDetail: (target: DetailTarget) => void;
}) {
  return (
    <ul className="data-list" role="list">
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className="data-row"
            aria-label={`${task.title}。${AGENT_LABELS[task.agentRole]}。${
              TASK_STATUS_LABELS[task.status]
            }。詳細を開く`}
            onClick={() => onOpenDetail({ kind: 'task', id: task.id })}
          >
            <span className="row-top">
              <Badge tone={TASK_STATUS_TONES[task.status]}>
                {TASK_STATUS_LABELS[task.status]}
              </Badge>
              <span className="row-time">
                <time dateTime={task.updatedAt}>{formatJst(task.updatedAt)}</time>
              </span>
            </span>
            <span className="row-headline">{task.title}</span>
            <span className="row-meta">
              {AGENT_LABELS[task.agentRole]}
              {task.dueAt === undefined
                ? ''
                : ` · 期限 ${formatJst(task.dueAt)}`}
            </span>
            <span className="row-action" aria-hidden="true">
              詳細 →
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function QuotaList({
  quotas,
  onOpenDetail,
}: {
  readonly quotas: readonly Quota[];
  readonly onOpenDetail: (target: DetailTarget) => void;
}) {
  return (
    <ul className="data-list" role="list">
      {quotas.map((quota) => {
        const level = quotaLevel(quota);
        const remaining =
          quota.remaining === null
            ? '残高不明'
            : `残り ${remainingText(quota)} ${quota.unit}`;
        return (
          <li key={quota.id}>
            <button
              type="button"
              className="data-row"
              aria-label={`${quota.service}。${remaining}。${limitText(
                quota,
              )}。詳細を開く`}
              onClick={() => onOpenDetail({ kind: 'quota', id: quota.id })}
            >
              <span className="row-top">
                <Badge
                  tone={
                    quota.remaining === 0
                      ? 'danger'
                      : QUOTA_LEVEL_TONES[level]
                  }
                >
                  {QUOTA_LEVEL_LABELS[level]}
                </Badge>
                <span className="row-time">
                  <time dateTime={quota.observedAt}>
                    {formatJst(quota.observedAt)}
                  </time>
                </span>
              </span>
              <span className="row-headline">{quota.service}</span>
              <span className="row-meta">
                {quota.scope} · {remaining} · {limitText(quota)}
              </span>
              <span className="row-meta">
                割合 {ratioText(quota)} · {quota.unit}
              </span>
              <span className="row-action" aria-hidden="true">
                詳細 →
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function StatusList({
  statuses,
  readMarks,
  onOpenDetail,
}: {
  readonly statuses: readonly StatusUpdate[];
  readonly readMarks: readonly ReadMark[];
  readonly onOpenDetail: (target: DetailTarget) => void;
}) {
  return (
    <ul className="data-list" role="list">
      {statuses.map((status) => {
        const read = isStatusRead(readMarks, status.id);
        return (
          <li key={status.id}>
            <button
              type="button"
              className="data-row"
              aria-label={`${status.summary}。${
                read ? '既読' : '未読'
              }。${AGENT_LABELS[status.agentRole]}。${
                STATUS_UPDATE_LABELS[status.status]
              }。詳細を開く`}
              onClick={() => onOpenDetail({ kind: 'status', id: status.id })}
            >
              <span className="row-top">
                <span className="badge-group">
                  <Badge tone={read ? 'neutral' : 'info'}>
                    {read ? '既読' : '未読'}
                  </Badge>
                  <Badge tone={STATUS_UPDATE_TONES[status.status]}>
                    {STATUS_UPDATE_LABELS[status.status]}
                  </Badge>
                </span>
                <span className="row-time">
                  <time dateTime={status.publishedAt}>
                    {formatJst(status.publishedAt)}
                  </time>
                </span>
              </span>
              <span className="row-headline">{status.summary}</span>
              <span className="row-meta">{AGENT_LABELS[status.agentRole]}</span>
              <span className="row-action" aria-hidden="true">
                詳細 →
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ListView({
  headingRef,
  tab,
  tasks,
  quotas,
  statuses,
  readMarks,
  filters,
  onFilter,
  onClearFilters,
  onOpenDetail,
}: ListViewProps) {
  const heading = HEADINGS[tab];
  const filteredTasks = filterTasks(tasks, filters);
  const filteredQuotas = filterQuotas(quotas, filters);
  const filteredStatuses = filterStatuses(statuses, readMarks, filters);
  const count =
    tab === 'tasks'
      ? filteredTasks.length
      : tab === 'quotas'
        ? filteredQuotas.length
        : filteredStatuses.length;

  return (
    <>
      <div className="page-intro">
        <p className="eyebrow">デモデータ</p>
        <h1 ref={headingRef} tabIndex={-1}>
          {heading.title}
        </h1>
        <p>{heading.description}</p>
      </div>

      <section className="filter-panel" aria-label="絞り込み">
        {tab !== 'quotas' ? (
          <FilterField
            id="agent-filter"
            label="担当"
            value={filters.agent}
            options={AGENT_OPTIONS}
            onChange={(value) =>
              onFilter({ agent: value as AgentFilter })
            }
          />
        ) : null}

        {tab === 'tasks' ? (
          <FilterField
            id="task-status-filter"
            label="状態"
            value={filters.taskStatus}
            options={TASK_STATUS_OPTIONS}
            onChange={(value) =>
              onFilter({ taskStatus: value as TaskStatusFilter })
            }
          />
        ) : null}

        {tab === 'quotas' ? (
          <FilterField
            id="quota-state-filter"
            label="残高の状態"
            value={filters.quotaState}
            options={QUOTA_OPTIONS}
            onChange={(value) =>
              onFilter({ quotaState: value as QuotaStateFilter })
            }
          />
        ) : null}

        {tab === 'status' ? (
          <>
            <FilterField
              id="status-state-filter"
              label="共有の状態"
              value={filters.statusState}
              options={STATUS_OPTIONS}
              onChange={(value) =>
                onFilter({ statusState: value as StatusStateFilter })
              }
            />
            <FilterField
              id="read-filter"
              label="既読"
              value={filters.readState}
              options={READ_OPTIONS}
              onChange={(value) =>
                onFilter({ readState: value as ReadFilter })
              }
            />
          </>
        ) : null}

        <div className="filter-actions">
          <p className="filter-result" role="status" aria-live="polite">
            {count}件を表示
          </p>
          {hasActiveFilters(filters, tab) ? (
            <button
              type="button"
              className="button button--quiet"
              onClick={onClearFilters}
            >
              絞り込みを解除
            </button>
          ) : null}
        </div>
      </section>

      {count === 0 ? (
        <div className="empty-state">
          <p>条件に合う項目はありません。</p>
          <button
            type="button"
            className="button button--quiet"
            onClick={onClearFilters}
          >
            絞り込みを解除
          </button>
        </div>
      ) : tab === 'tasks' ? (
        <TaskList tasks={filteredTasks} onOpenDetail={onOpenDetail} />
      ) : tab === 'quotas' ? (
        <QuotaList quotas={filteredQuotas} onOpenDetail={onOpenDetail} />
      ) : (
        <StatusList
          statuses={filteredStatuses}
          readMarks={readMarks}
          onOpenDetail={onOpenDetail}
        />
      )}
    </>
  );
}
