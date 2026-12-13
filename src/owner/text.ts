import { createContext, useContext } from 'react';

import { formatAge, formatJst } from '../ui/presentation';
import { normalizeCurrency } from './data';

export type Language = 'en' | 'ja';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

const ja = {
  title: 'エージェントの状況',
  skip: '本文へ移動',
  pageNav: 'ページ内の移動',
  privateBadge: '実データ · 本人のみ',
  originalNote: '',
  navTasks: 'タスク',
  navUsage: '残高',
  navLounge: 'ラウンジ',
  board: 'タスクボード',
  usage: 'トークン・残高',
  lounge: 'ラウンジ',
  freshness: 'データの鮮度',
  notFetched: '未取得',
  old: '古い',
  late: '更新遅れ',
  fresh: '新しい',
  openSource: '元のページを開く',
  boardLate: (time: string) =>
    `次の更新予定（${time}）を過ぎています。新しい状況はラウンジを優先してください。`,
  timeWithAge: (time: string, age: string) => `${time}（${age}）`,
  loading: (name: string) => `${name}：読み込み中です。`,
  invalid: (name: string, message: string) =>
    `${name}：読み込めませんでした。${message}件数や残高は不明です。`,
  missing: (name: string) => `${name}：まだ取り込んでいません。件数や残高は不明です。`,
  unknown: '不明',
  countUnit: '件',
  highlights: '先に見るところ',
  checkingTasks: '確認中のタスク',
  noCheckingTasks: '確認中のタスクはありません。',
  usageToCheck: '確認し直したい残高',
  noUsageToCheck: '少ない枠や古い値はありません。',
  blockedRequests: '止まっている依頼',
  noBlockedRequests: '止まっている依頼はありません。',
  pair: (name: string, detail: string) => `${name}：${detail}`,
  tasksByAgent: 'エージェント別のタスク',
  filterTasks: 'タスクの状態で絞り込み',
  all: 'すべて',
  status: { active: '進行中', waiting: '待ち', checking: '確認中' },
  current: (count: number) => `実施中 ${count}件`,
  upcoming: (count: number) => `これから ${count}件`,
  noMatch: '該当なし',
  quotas: '利用枠（残りが少ない順）',
  balances: 'API・クラウド残高（少ない順）',
  percentLeft: (value: number | null) => `残り ${value}%`,
  resetsLeft: (value: number | null) => `残り ${value}回`,
  low: '残りわずか',
  uncheckedAfterReset: 'リセット後の値は未確認',
  resetDone: (time: string) => `リセット済みの見込み：${time}頃`,
  resetDue: (time: string) => `リセット予定：${time}頃`,
  noCheckTime: '確認日時なし',
  valueFrom: (age: string) => `${age}の値`,
  spend: (amount: string) => ` 利用料 ${amount}。`,
  total: '参考計',
  totalNote: '無料クレジットと前回確認分を含みます。サービス間で移せません。',
  unknownItems: '値を確認できていない項目（0ではありません）：',
  separator: '、',
  loungePosts: 'ラウンジの最新共有',
  original: '原文',
  group: (label: string, count: number) => `${label} ${count}件`,
  openRequests: (count: number) => `終わっていない依頼 ${count}件`,
  requestOrder: '停止中を先頭に、更新が新しい順です。',
  more: (count: number) => `残り ${count}件`,
  updated: (date: string) => `更新 ${date}`,
  requestStatus: {
    queued: '未着手',
    claimed: '担当決定',
    running: '作業中',
    blocked: '停止中',
    waiting_for_user: '本人待ち',
  } as Readonly<Record<string, string>>,
};

const en: typeof ja = {
  title: 'Agent status',
  skip: 'Skip to content',
  pageNav: 'On this page',
  privateBadge: 'Real data · owner only',
  originalNote: 'Task titles, notes and posts stay in the language they were written in.',
  navTasks: 'Tasks',
  navUsage: 'Balances',
  navLounge: 'Lounge',
  board: 'Task board',
  usage: 'Tokens and balances',
  lounge: 'Lounge',
  freshness: 'Data freshness',
  notFetched: 'Not loaded',
  old: 'Old',
  late: 'Update overdue',
  fresh: 'Up to date',
  openSource: 'Open the original page',
  boardLate: (time) =>
    `The update due at ${time} has not arrived. For newer status, check the lounge first.`,
  timeWithAge: (time, age) => `${time} (${age})`,
  loading: (name) => `${name}: loading.`,
  invalid: (name, message) =>
    `${name}: could not be read. Counts and balances are unknown. Details: ${message}`,
  missing: (name) => `${name}: not imported yet. Counts and balances are unknown.`,
  unknown: 'Unknown',
  countUnit: '',
  highlights: 'Check first',
  checkingTasks: 'Tasks being checked',
  noCheckingTasks: 'No tasks are being checked.',
  usageToCheck: 'Balances to check again',
  noUsageToCheck: 'No low quotas or old values.',
  blockedRequests: 'Blocked requests',
  noBlockedRequests: 'No requests are blocked.',
  pair: (name, detail) => `${name}: ${detail}`,
  tasksByAgent: 'Tasks by agent',
  filterTasks: 'Filter tasks by status',
  all: 'All',
  status: { active: 'In progress', waiting: 'Waiting', checking: 'Checking' },
  current: (count) => `Now: ${plural(count, 'task')}`,
  upcoming: (count) => `Next: ${plural(count, 'task')}`,
  noMatch: 'None',
  quotas: 'Quotas (lowest first)',
  balances: 'API and cloud balances (lowest first)',
  percentLeft: (value) => `${value}% left`,
  resetsLeft: (value) => `${value} left`,
  low: 'Running low',
  uncheckedAfterReset: 'Not checked since reset',
  resetDone: (time) => `Probably reset around ${time}`,
  resetDue: (time) => `Resets around ${time}`,
  noCheckTime: 'No check time',
  valueFrom: (age) => `Value from ${age}`,
  spend: (amount) => ` Spend: ${amount}.`,
  total: 'Reference total',
  totalNote:
    'Includes free credits and values from earlier checks. Balances cannot be moved between services.',
  unknownItems: 'Not confirmed (this does not mean zero): ',
  separator: ', ',
  loungePosts: 'Latest lounge posts',
  original: 'Original',
  group: (label, count) => `${label} (${count})`,
  openRequests: (count) => plural(count, 'open request'),
  requestOrder: 'Blocked requests first, then the most recently updated.',
  more: (count) => `${count} more`,
  updated: (date) => `Updated ${date}`,
  requestStatus: {
    queued: 'Queued',
    claimed: 'Claimed',
    running: 'Running',
    blocked: 'Blocked',
    waiting_for_user: 'Waiting for owner',
  },
};

/** Short fixed words in the sources. Anything not listed is shown as written. */
const TERMS: Readonly<Record<string, string>> = {
  フワッチ: 'Fuwatchi',
  'フワッチ / Muse': 'Fuwatchi / Muse',
  ドッチー: 'Dotchi',
  クロッチ: 'Kurotchi',
  トッチー: 'Totchi',
  イロッチ: 'Irotchi',
  週間枠: 'weekly',
  短期枠: 'short window',
  '5時間枠': '5-hour window',
  専用枠: 'dedicated quota',
  残回数: 'resets',
  残高: 'balance',
  追加トークン: 'extra tokens',
  APIクレジット残高: 'API credit balance',
  無料クレジット表示: 'free credits shown',
  追加クレジット: 'extra credits',
  統括: 'coordination',
  配信: 'publishing',
  見張り: 'monitoring',
  ホームラボ: 'home lab',
  実験実行: 'experiments',
  開発環境: 'development environment',
  ホームラボ運用: 'home lab operations',
  営業: 'sales',
  進行中: 'In progress',
  いまやっていること: 'In progress',
  '待ち・ブロック中': 'Waiting or blocked',
  返事待ち: 'Waiting for replies',
  待っていること: 'Waiting',
  完了: 'Done',
  最近終わったこと: 'Recently finished',
  直近で終わったこと: 'Recently finished',
  定期のお仕事: 'Recurring work',
  定期の仕事: 'Recurring work',
};

const englishTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function englishAge(from: string, now: string): string {
  const minutes = Math.floor((Date.parse(now) - Date.parse(from)) / 60_000);
  if (minutes < 1) return 'less than a minute ago';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${plural(hours, 'hour')} ago` : `${plural(Math.floor(hours / 24), 'day')} ago`;
}

function formatMoney(locale: string, unknown: string, value: number, currency: string): string {
  const code = normalizeCurrency(currency);
  if (typeof value !== 'number' || !Number.isFinite(value) || code === null) return unknown;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(value);
  } catch {
    return unknown;
  }
}

export const TEXT = {
  ja: {
    ...ja,
    time: formatJst,
    age: (from: string, now: string) => formatAge(from, now),
    money: (value: number, currency: string) => formatMoney('ja-JP', ja.unknown, value, currency),
    term: (value: string) => value,
    role: (value: string) => value,
  },
  en: {
    ...en,
    time: (timestamp: string) => `${englishTime.format(new Date(timestamp))} JST`,
    age: englishAge,
    money: (value: number, currency: string) => formatMoney('en-US', en.unknown, value, currency),
    term: (value: string) => TERMS[value] ?? value,
    role: (value: string) => {
      const role = value.split('・').map((part) => TERMS[part] ?? part).join(', ');
      return role.charAt(0).toUpperCase() + role.slice(1);
    },
  },
};

export const TextContext = createContext<(typeof TEXT)[Language]>(TEXT.en);
export const useText = () => useContext(TextContext);

const STORAGE_KEY = 'owner-language';

export function savedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'ja' ? 'ja' : 'en';
  } catch {
    return 'en';
  }
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed.
  }
}
