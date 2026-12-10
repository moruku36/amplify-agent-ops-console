import {
  calculateQuotaPace,
  classifyQuota,
  DEFAULT_LOW_QUOTA_PERCENT,
  type AttentionItem,
  type LowQuotaThreshold,
  type QuotaLevel,
} from '../domain/alerts';
import {
  classifySourceFreshness,
  DEFAULT_FRESHNESS_HOURS,
  type Freshness,
} from '../domain/freshness';
import { DEMO_NOW } from '../domain/fixtures';
import type {
  AgentRole,
  Quota,
  SourceKey,
  StatusUpdateStatus,
  TaskStatus,
} from '../domain/types';
import type {
  AttentionCategory,
  DetailEntity,
  ListTab,
} from './model';

export type Tone = 'danger' | 'warning' | 'info' | 'neutral' | 'success';

export const AGENT_LABELS: Readonly<Record<AgentRole, string>> = {
  media: 'メディア・連絡',
  research: '研究',
  development: '開発・運用',
  sales: '営業',
};

export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  active: '進行中',
  waiting: '待ち',
  needs_review: '要確認',
  done: '完了',
};

export const STATUS_UPDATE_LABELS: Readonly<Record<StatusUpdateStatus, string>> = {
  done: '完了',
  active: '進行中',
  waiting: '待ち',
};

export const QUOTA_LEVEL_LABELS: Readonly<Record<QuotaLevel, string>> = {
  low: '低下',
  unknown: '不明',
  healthy: '正常',
};

export const TASK_STATUS_TONES: Readonly<Record<TaskStatus, Tone>> = {
  active: 'info',
  waiting: 'neutral',
  needs_review: 'warning',
  done: 'success',
};

export const STATUS_UPDATE_TONES: Readonly<Record<StatusUpdateStatus, Tone>> = {
  done: 'success',
  active: 'info',
  waiting: 'neutral',
};

export const QUOTA_LEVEL_TONES: Readonly<Record<QuotaLevel, Tone>> = {
  low: 'warning',
  unknown: 'neutral',
  healthy: 'success',
};

export const CATEGORY_LABELS: Readonly<Record<AttentionCategory, string>> = {
  tasks: 'タスク',
  quotas: '残高',
  status: '状態共有',
};

export const TAB_LABELS: Readonly<Record<ListTab, string>> = {
  tasks: 'タスク',
  quotas: '残高',
  status: '共有',
};

export const SOURCE_LABELS: Readonly<Record<SourceKey, string>> = {
  tasks: 'タスクボード',
  quotas: '日次残高記録',
  status: 'GitHub のラウンジ',
};

const jstFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const numberFormatter = new Intl.NumberFormat('ja-JP', {
  maximumFractionDigits: 1,
});

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatJst(timestamp: string): string {
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return '時刻不明';
  return `${jstFormatter.format(new Date(parsed))} JST`;
}

export function formatUtc(timestamp: string): string {
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return '時刻不明';
  const iso = new Date(parsed).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function formatAge(timestamp: string, now = DEMO_NOW): string {
  const from = Date.parse(timestamp);
  const to = Date.parse(now);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return '時刻不明';
  const diff = to - from;
  if (diff < 0) return 'デモ時刻より後';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return '1分未満';
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前`;
  const days = Math.floor(hours / 24);
  return `${days}日前`;
}

export type FreshnessLabel = {
  readonly state: Freshness;
  readonly text: string;
  readonly description: string;
  readonly tone: Tone;
};

export function freshnessLabel(
  source: SourceKey,
  observedAt: string,
): FreshnessLabel {
  const state = classifySourceFreshness(source, observedAt, DEMO_NOW);
  const hours = DEFAULT_FRESHNESS_HOURS[source];
  return state === 'fresh'
    ? {
        state,
        text: '新鮮',
        description: `${hours}時間以内`,
        tone: 'success',
      }
    : {
        state,
        text: '古い',
        description: `${hours}時間超`,
        tone: 'danger',
      };
}

export function quotaLevel(quota: Quota): QuotaLevel {
  return classifyQuota(quota);
}

export function remainingText(quota: Quota): string {
  return quota.remaining === null ? '不明' : formatNumber(quota.remaining);
}

export function limitText(quota: Quota): string {
  return quota.limit === undefined
    ? '上限不明'
    : `上限 ${formatNumber(quota.limit)} ${quota.unit}`;
}

export function quotaRatioPercent(quota: Quota): number | null {
  if (quota.remaining === null || quota.limit === undefined) return null;
  return (quota.remaining / quota.limit) * 100;
}

export function ratioText(quota: Quota): string {
  const ratio = quotaRatioPercent(quota);
  return ratio === null ? '算出不可' : `${formatNumber(ratio)}%`;
}

function formatDuration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}分`;
  return `${formatNumber(hours)}時間`;
}

export function quotaPaceText(quota: Quota): string {
  const pace = calculateQuotaPace(quota);
  if (pace.status === 'available') {
    if (pace.consumed === 0) {
      return `${formatDuration(pace.elapsedHours)}で消費なし（0 ${quota.unit}/時）`;
    }
    return `${formatDuration(pace.elapsedHours)}で${formatNumber(pace.consumed)} ${
      quota.unit
    }を消費（1時間あたり${formatNumber(pace.perHour)} ${quota.unit}）`;
  }

  switch (pace.reason) {
    case 'missing_previous':
      return '比較できる前回値がありません。算出しません。';
    case 'unknown_remaining':
      return '残高が不明のため算出できません。';
    case 'invalid_interval':
      return '観測時刻の前後関係が不正なため算出できません。';
    case 'replenished':
      return '残高が増えたため、消費ペースは算出できません。';
  }
}

export function thresholdText(threshold: LowQuotaThreshold): string {
  return threshold.kind === 'percent'
    ? `上限の${formatNumber(threshold.percent)}%以下`
    : `残量${formatNumber(threshold.remaining)}以下`;
}

export function quotaJudgementText(quota: Quota): string {
  const level = quotaLevel(quota);
  if (level === 'unknown') return '残高が不明です。0ではありません。';
  if (quota.remaining === 0) return '残高が0のため、低下として扱います。';
  if (level === 'low') {
    return `既定のしきい値（上限の${DEFAULT_LOW_QUOTA_PERCENT}%以下）に該当します。`;
  }
  if (quota.limit === undefined) {
    return '上限が不明なため、低下かどうかは判定できません。';
  }
  return `既定のしきい値（上限の${DEFAULT_LOW_QUOTA_PERCENT}%以下）を超えています。`;
}

export function attentionBadge(item: AttentionItem): {
  readonly text: string;
  readonly tone: Tone;
} {
  switch (item.kind) {
    case 'task_overdue':
      return { text: '期限超過', tone: 'danger' };
    case 'task_review':
      return { text: '要確認', tone: 'warning' };
    case 'quota_low':
      return {
        text: '残高低下',
        tone: item.reason === 'zero' ? 'danger' : 'warning',
      };
    case 'quota_unknown':
      return { text: '残高不明', tone: 'neutral' };
    case 'status_unread':
      return { text: '未読', tone: 'info' };
  }
}

export function attentionCategory(item: AttentionItem): AttentionCategory {
  if (item.kind === 'task_overdue' || item.kind === 'task_review') {
    return 'tasks';
  }
  if (item.kind === 'quota_low' || item.kind === 'quota_unknown') {
    return 'quotas';
  }
  return 'status';
}

export function attentionHeadline(item: AttentionItem): string {
  switch (item.kind) {
    case 'task_overdue':
    case 'task_review':
      return item.task.title;
    case 'quota_low':
    case 'quota_unknown':
      return `${item.quota.service} の残高`;
    case 'status_unread':
      return item.status.summary;
  }
}

export function attentionMeta(item: AttentionItem): string {
  switch (item.kind) {
    case 'task_overdue':
    case 'task_review':
      return `${AGENT_LABELS[item.task.agentRole]} · ${
        TASK_STATUS_LABELS[item.task.status]
      }`;
    case 'quota_low':
    case 'quota_unknown':
      return `${item.quota.scope} · ${item.quota.unit}`;
    case 'status_unread':
      return `${AGENT_LABELS[item.status.agentRole]} · ${
        STATUS_UPDATE_LABELS[item.status.status]
      }`;
  }
}

export function attentionReason(item: AttentionItem): string {
  switch (item.kind) {
    case 'task_overdue':
      return item.task.dueAt === undefined
        ? '期限を過ぎています。'
        : `期限 ${formatJst(item.task.dueAt)} を過ぎています。`;
    case 'task_review':
      return '承認または返答の判断が必要です。';
    case 'quota_low': {
      if (item.reason === 'zero') return '残高が0です。';
      if (item.ratioPercent !== null) {
        return `残り${formatNumber(item.ratioPercent)}%です。`;
      }
      return `残り${remainingText(item.quota)} ${item.quota.unit}です。`;
    }
    case 'quota_unknown':
      return '残高が不明です。0ではありません。';
    case 'status_unread':
      return `未読です。公開 ${formatJst(item.status.publishedAt)}`;
  }
}

export function attentionTopLine(item: AttentionItem): string {
  switch (item.kind) {
    case 'task_overdue':
    case 'task_review':
      return item.task.title;
    case 'quota_low':
      if (item.reason === 'zero') return `${item.quota.service} 残高0`;
      return `${item.quota.service} 残り${remainingText(item.quota)} ${
        item.quota.unit
      }`;
    case 'quota_unknown':
      return `${item.quota.service} 残高不明`;
    case 'status_unread':
      return item.status.summary;
  }
}

export function detailTitle(detail: DetailEntity): string {
  if (detail.kind === 'task') return detail.task.title;
  if (detail.kind === 'quota') return `${detail.quota.service} の残高`;
  return detail.status.summary;
}

export function detailCategoryLabel(detail: DetailEntity): string {
  if (detail.kind === 'task') return 'タスク';
  if (detail.kind === 'quota') return '残高';
  return '状態共有';
}
