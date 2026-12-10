import {
  buildAttentionQueue,
  classifyQuota,
  type AttentionItem,
  type QuotaLevel,
} from '../domain/alerts';
import {
  DEMO_NOW,
  demoOwnerId,
  demoQuotasSnapshot,
  demoReadMarks,
  demoStatusSnapshot,
  demoTasksSnapshot,
} from '../domain/fixtures';
import type {
  AgentRole,
  Quota,
  ReadMark,
  SourceKey,
  StatusUpdate,
  StatusUpdateStatus,
  Task,
  TaskStatus,
} from '../domain/types';

export const LIST_TABS = ['tasks', 'quotas', 'status'] as const;
export type ListTab = (typeof LIST_TABS)[number];

export type DetailKind = 'task' | 'quota' | 'status';

export type DetailTarget = {
  readonly kind: DetailKind;
  readonly id: string;
};

export type DetailOrigin = 'home' | ListTab;

export type View =
  | { readonly name: 'home' }
  | { readonly name: 'list'; readonly tab: ListTab }
  | {
      readonly name: 'detail';
      readonly target: DetailTarget;
      readonly from: DetailOrigin;
    };

export type AgentFilter = AgentRole | 'all';
export type TaskStatusFilter = TaskStatus | 'all';
export type QuotaStateFilter = QuotaLevel | 'all';
export type StatusStateFilter = StatusUpdateStatus | 'all';
export type ReadFilter = 'all' | 'unread' | 'read';

export type Filters = {
  readonly agent: AgentFilter;
  readonly taskStatus: TaskStatusFilter;
  readonly quotaState: QuotaStateFilter;
  readonly statusState: StatusStateFilter;
  readonly readState: ReadFilter;
};

export const INITIAL_FILTERS: Filters = {
  agent: 'all',
  taskStatus: 'all',
  quotaState: 'all',
  statusState: 'all',
  readState: 'all',
};

export type DemoState = {
  readonly view: View;
  readonly filters: Filters;
  readonly readMarks: readonly ReadMark[];
  readonly announcement: string;
};

export type DemoAction =
  | { readonly type: 'go-home' }
  | { readonly type: 'go-list'; readonly tab: ListTab }
  | { readonly type: 'open-detail'; readonly target: DetailTarget }
  | { readonly type: 'back' }
  | { readonly type: 'set-filter'; readonly filters: Partial<Filters> }
  | { readonly type: 'clear-filters' }
  | {
      readonly type: 'set-status-read';
      readonly statusId: string;
      readonly read: boolean;
    }
  | { readonly type: 'reset' };

export function createInitialDemoState(): DemoState {
  return {
    view: { name: 'home' },
    filters: { ...INITIAL_FILTERS },
    readMarks: demoReadMarks.map((mark) => ({ ...mark })),
    announcement: '',
  };
}

function originOf(view: View): DetailOrigin {
  if (view.name === 'list') return view.tab;
  if (view.name === 'detail') return view.from;
  return 'home';
}

function viewFromOrigin(origin: DetailOrigin): View {
  return origin === 'home' ? { name: 'home' } : { name: 'list', tab: origin };
}

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case 'go-home':
      return { ...state, view: { name: 'home' }, announcement: '' };
    case 'go-list':
      return {
        ...state,
        view: { name: 'list', tab: action.tab },
        announcement: '',
      };
    case 'open-detail':
      return {
        ...state,
        view: {
          name: 'detail',
          target: action.target,
          from: originOf(state.view),
        },
        announcement: '',
      };
    case 'back':
      if (state.view.name !== 'detail') return state;
      return {
        ...state,
        view: viewFromOrigin(state.view.from),
        announcement: '',
      };
    case 'set-filter':
      return {
        ...state,
        filters: { ...state.filters, ...action.filters },
        announcement: '',
      };
    case 'clear-filters':
      return {
        ...state,
        filters: { ...INITIAL_FILTERS },
        announcement: '',
      };
    case 'set-status-read': {
      const marks = state.readMarks.filter(
        (mark) =>
          !(mark.ownerId === demoOwnerId && mark.statusId === action.statusId),
      );
      if (action.read) {
        marks.push({
          ownerId: demoOwnerId,
          statusId: action.statusId,
          readAt: DEMO_NOW,
        });
      }
      return {
        ...state,
        readMarks: marks,
        announcement: action.read
          ? '状態共有を既読にしました。'
          : '状態共有を未読に戻しました。',
      };
    }
    case 'reset':
      return {
        ...createInitialDemoState(),
        announcement: 'デモを初期状態に戻しました。',
      };
    default:
      return state;
  }
}

export function viewKey(view: View): string {
  if (view.name === 'detail') {
    return `detail:${view.target.kind}:${view.target.id}`;
  }
  return view.name === 'list' ? `list:${view.tab}` : 'home';
}

export function isStatusRead(
  readMarks: readonly ReadMark[],
  statusId: string,
): boolean {
  return readMarks.some(
    (mark) => mark.ownerId === demoOwnerId && mark.statusId === statusId,
  );
}

export function buildDemoAttention(
  readMarks: readonly ReadMark[],
): AttentionItem[] {
  return buildAttentionQueue({
    tasks: demoTasksSnapshot.items,
    quotas: demoQuotasSnapshot.items,
    statuses: demoStatusSnapshot.items,
    now: DEMO_NOW,
    ownerId: demoOwnerId,
    readMarks,
  });
}

export type AttentionCategory = ListTab;

export type AttentionGroups = Readonly<Record<AttentionCategory, AttentionItem[]>>;

export function categoryForAttention(item: AttentionItem): AttentionCategory {
  if (item.kind === 'task_overdue' || item.kind === 'task_review') {
    return 'tasks';
  }
  if (item.kind === 'quota_low' || item.kind === 'quota_unknown') {
    return 'quotas';
  }
  return 'status';
}

export function groupAttention(items: readonly AttentionItem[]): AttentionGroups {
  const groups: Record<AttentionCategory, AttentionItem[]> = {
    tasks: [],
    quotas: [],
    status: [],
  };
  for (const item of items) {
    groups[categoryForAttention(item)].push(item);
  }
  return groups;
}

export type DetailEntity =
  | { readonly kind: 'task'; readonly task: Task }
  | { readonly kind: 'quota'; readonly quota: Quota }
  | { readonly kind: 'status'; readonly status: StatusUpdate };

export function resolveDetail(target: DetailTarget): DetailEntity | undefined {
  if (target.kind === 'task') {
    const task = demoTasksSnapshot.items.find((item) => item.id === target.id);
    return task === undefined ? undefined : { kind: 'task', task };
  }
  if (target.kind === 'quota') {
    const quota = demoQuotasSnapshot.items.find((item) => item.id === target.id);
    return quota === undefined ? undefined : { kind: 'quota', quota };
  }
  const status = demoStatusSnapshot.items.find((item) => item.id === target.id);
  return status === undefined ? undefined : { kind: 'status', status };
}

export function sourceForDetail(detail: DetailEntity): SourceKey {
  if (detail.kind === 'task') return 'tasks';
  if (detail.kind === 'quota') return 'quotas';
  return 'status';
}

export function detailTargetForAttention(item: AttentionItem): DetailTarget {
  if (item.kind === 'task_overdue' || item.kind === 'task_review') {
    return { kind: 'task', id: item.task.id };
  }
  if (item.kind === 'quota_low' || item.kind === 'quota_unknown') {
    return { kind: 'quota', id: item.quota.id };
  }
  return { kind: 'status', id: item.status.id };
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sortNewest<T extends { readonly id: string }>(
  items: readonly T[],
  timestamp: (item: T) => string,
): T[] {
  return [...items].sort((left, right) => {
    const byTime = Date.parse(timestamp(right)) - Date.parse(timestamp(left));
    return byTime !== 0 ? byTime : compareStrings(left.id, right.id);
  });
}

export function filterTasks(
  tasks: readonly Task[],
  filters: Filters,
): Task[] {
  return sortNewest(
    tasks.filter(
      (task) =>
        (filters.agent === 'all' || task.agentRole === filters.agent) &&
        (filters.taskStatus === 'all' || task.status === filters.taskStatus),
    ),
    (task) => task.updatedAt,
  );
}

const QUOTA_LEVEL_ORDER: Readonly<Record<QuotaLevel, number>> = {
  low: 0,
  unknown: 1,
  healthy: 2,
};

export function filterQuotas(
  quotas: readonly Quota[],
  filters: Filters,
): Quota[] {
  return [...quotas]
    .filter(
      (quota) =>
        filters.quotaState === 'all' ||
        classifyQuota(quota) === filters.quotaState,
    )
    .sort((left, right) => {
      const byLevel =
        QUOTA_LEVEL_ORDER[classifyQuota(left)] -
        QUOTA_LEVEL_ORDER[classifyQuota(right)];
      if (byLevel !== 0) return byLevel;
      const byService = compareStrings(left.service, right.service);
      if (byService !== 0) return byService;
      return compareStrings(left.id, right.id);
    });
}

export function filterStatuses(
  statuses: readonly StatusUpdate[],
  readMarks: readonly ReadMark[],
  filters: Filters,
): StatusUpdate[] {
  return sortNewest(
    statuses.filter((status) => {
      const read = isStatusRead(readMarks, status.id);
      return (
        (filters.agent === 'all' || status.agentRole === filters.agent) &&
        (filters.statusState === 'all' ||
          status.status === filters.statusState) &&
        (filters.readState === 'all' ||
          (filters.readState === 'read' ? read : !read))
      );
    }),
    (status) => status.publishedAt,
  );
}

export function hasActiveFilters(filters: Filters, tab: ListTab): boolean {
  if (tab === 'tasks') {
    return filters.agent !== 'all' || filters.taskStatus !== 'all';
  }
  if (tab === 'quotas') {
    return filters.quotaState !== 'all';
  }
  return (
    filters.agent !== 'all' ||
    filters.statusState !== 'all' ||
    filters.readState !== 'all'
  );
}
