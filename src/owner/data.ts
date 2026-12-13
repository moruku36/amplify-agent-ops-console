/**
 * Real data for the owner-only dashboard. It is read at runtime from the
 * git-ignored `private-data/` directory and is never bundled or committed.
 */
export type BoardStatus = 'active' | 'waiting' | 'checking';
export type BoardTask = { readonly title: string; readonly status: BoardStatus };
export type BoardAgent = {
  readonly id: string;
  readonly name: string;
  readonly product: string;
  readonly role: string;
  readonly current: readonly BoardTask[];
  readonly upcoming: readonly BoardTask[];
};
export type Board = {
  readonly version: 1;
  readonly observedAt: string;
  readonly nextUpdateAt?: string;
  readonly sourceUrl: string;
  readonly agents: readonly BoardAgent[];
};

/** One item of the AI usage watch export (`/api/morning` or its JSON download). */
export type UsageItem = {
  readonly id: string;
  readonly name: string;
  readonly kind: 'quota' | 'balance';
  readonly label: string;
  readonly value: number | null;
  readonly currency: string;
  readonly observed: string | null;
  readonly reset: string | null;
  readonly note: string;
  readonly direction?: 'remaining' | 'used';
  readonly spend?: number | null;
  readonly spendCurrency?: string;
};
export type Usage = {
  readonly version: 1;
  /** Optional link added by hand; the export itself has none. */
  readonly sourceUrl?: string;
  readonly items: readonly UsageItem[];
};

export type LoungeGroup = { readonly label: string; readonly items: readonly string[] };
export type LoungePost = {
  readonly agent: string;
  readonly publishedAt: string;
  readonly sourceUrl: string;
  readonly groups: readonly LoungeGroup[];
};
export type LoungeRequest = {
  readonly id: string;
  readonly route: string;
  readonly title: string;
  readonly status: string;
  readonly updated: string;
  readonly sourceUrl: string;
};
export type Lounge = {
  readonly version: 1;
  readonly fetchedAt: string;
  readonly sourceUrl: string;
  readonly posts: readonly LoungePost[];
  readonly requests: readonly LoungeRequest[];
};

type Json = Record<string, unknown>;

function fail(path: string): never {
  throw new TypeError(`${path} の形式が正しくありません。`);
}
function object(value: unknown, path: string): Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : fail(path);
}
function list(value: unknown, path: string): readonly unknown[] {
  return Array.isArray(value) ? value : fail(path);
}
function text(value: unknown, path: string): string {
  return typeof value === 'string' ? value : fail(path);
}
function time(value: unknown, path: string): string {
  return Number.isFinite(Date.parse(text(value, path))) ? (value as string) : fail(path);
}
function https(value: unknown, path: string): string {
  return text(value, path).startsWith('https://') ? (value as string) : fail(path);
}
function amount(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fail(path);
}
function version1(value: unknown, path: string): Json {
  const root = object(value, path);
  return root.version === 1 ? root : fail(`${path}.version`);
}

function boardTasks(value: unknown, path: string): readonly BoardTask[] {
  return list(value, path).map((entry, index) => {
    const task = object(entry, `${path}[${index}]`);
    const status = task.status;
    if (status !== 'active' && status !== 'waiting' && status !== 'checking') {
      return fail(`${path}[${index}].status`);
    }
    return { title: text(task.title, `${path}[${index}].title`), status };
  });
}

export function parseBoard(value: unknown): Board {
  const root = version1(value, 'board');
  return {
    version: 1,
    observedAt: time(root.observedAt, 'board.observedAt'),
    ...(root.nextUpdateAt === undefined
      ? {}
      : { nextUpdateAt: time(root.nextUpdateAt, 'board.nextUpdateAt') }),
    sourceUrl: https(root.sourceUrl, 'board.sourceUrl'),
    agents: list(root.agents, 'board.agents').map((entry, index) => {
      const path = `board.agents[${index}]`;
      const agent = object(entry, path);
      return {
        id: text(agent.id, `${path}.id`),
        name: text(agent.name, `${path}.name`),
        product: text(agent.product, `${path}.product`),
        role: text(agent.role, `${path}.role`),
        current: boardTasks(agent.current, `${path}.current`),
        upcoming: boardTasks(agent.upcoming, `${path}.upcoming`),
      };
    }),
  };
}

const CURRENCY_CODE = /^[A-Za-z]{3}$/;

/** Validates an Intl well-formed 3-letter ASCII currency code before uppercasing. */
export function normalizeCurrency(value: unknown): string | null {
  if (typeof value !== 'string' || !CURRENCY_CODE.test(value)) return null;
  return value.toUpperCase();
}

function currencyCode(value: unknown, path: string, required: boolean): string {
  if (value === undefined || value === null || value === '') {
    return required ? fail(path) : '';
  }
  return normalizeCurrency(value) ?? fail(path);
}

export function parseUsage(value: unknown): Usage {
  const root = version1(value, 'usage');
  return {
    version: 1,
    ...(root.sourceUrl === undefined
      ? {}
      : { sourceUrl: https(root.sourceUrl, 'usage.sourceUrl') }),
    items: list(root.items, 'usage.items').map((entry, index) => {
      const path = `usage.items[${index}]`;
      const item = object(entry, path);
      if (item.kind !== 'quota' && item.kind !== 'balance') return fail(`${path}.kind`);
      const itemValue = amount(item.value, `${path}.value`);
      const spend = amount(item.spend, `${path}.spend`);
      const currency = currencyCode(
        item.currency,
        `${path}.currency`,
        item.kind === 'balance' && itemValue !== null,
      );
      const spendCurrency = currencyCode(
        item.spendCurrency ?? currency,
        `${path}.spendCurrency`,
        spend !== null,
      );
      return {
        id: text(item.id, `${path}.id`),
        name: text(item.name, `${path}.name`),
        kind: item.kind,
        label: text(item.label ?? '', `${path}.label`),
        value: itemValue,
        currency,
        observed: item.observed == null ? null : time(item.observed, `${path}.observed`),
        reset: item.reset == null ? null : time(item.reset, `${path}.reset`),
        note: text(item.note ?? '', `${path}.note`),
        direction: item.direction === 'used' ? 'used' : 'remaining',
        spend,
        spendCurrency,
      };
    }),
  };
}

export function parseLounge(value: unknown): Lounge {
  const root = version1(value, 'lounge');
  return {
    version: 1,
    fetchedAt: time(root.fetchedAt, 'lounge.fetchedAt'),
    sourceUrl: https(root.sourceUrl, 'lounge.sourceUrl'),
    posts: list(root.posts, 'lounge.posts').map((entry, index) => {
      const path = `lounge.posts[${index}]`;
      const post = object(entry, path);
      return {
        agent: text(post.agent, `${path}.agent`),
        publishedAt: time(post.publishedAt, `${path}.publishedAt`),
        sourceUrl: https(post.sourceUrl, `${path}.sourceUrl`),
        groups: list(post.groups, `${path}.groups`).map((groupEntry, groupIndex) => {
          const groupPath = `${path}.groups[${groupIndex}]`;
          const group = object(groupEntry, groupPath);
          return {
            label: text(group.label, `${groupPath}.label`),
            items: list(group.items, `${groupPath}.items`).map((item) => text(item, groupPath)),
          };
        }),
      };
    }),
    requests: list(root.requests, 'lounge.requests').map((entry, index) => {
      const path = `lounge.requests[${index}]`;
      const request = object(entry, path);
      return {
        id: text(request.id, `${path}.id`),
        route: text(request.route, `${path}.route`),
        title: text(request.title, `${path}.title`),
        status: text(request.status, `${path}.status`),
        updated: text(request.updated, `${path}.updated`),
        sourceUrl: https(request.sourceUrl, `${path}.sourceUrl`),
      };
    }),
  };
}

export type Loaded<T> =
  | { readonly state: 'loading' }
  | { readonly state: 'missing' }
  | { readonly state: 'invalid'; readonly message: string }
  | { readonly state: 'ready'; readonly data: T };

/** Vite answers unknown paths with HTML, so a non-JSON reply means "not there". */
export async function loadPrivate<T>(
  file: string,
  parse: (value: unknown) => T,
): Promise<Loaded<T>> {
  try {
    const response = await fetch(`/private-data/${file}`, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
      return { state: 'missing' };
    }
    return { state: 'ready', data: parse(await response.json()) };
  } catch (error) {
    return {
      state: 'invalid',
      message: error instanceof Error ? error.message : '読み込めませんでした。',
    };
  }
}

const LOW_PERCENT = 20;
const USAGE_FRESH_HOURS = 36;

/** `chatgpt-reset` counts remaining resets; every other quota is a percentage. */
export function isCount(item: UsageItem): boolean {
  return item.id === 'chatgpt-reset';
}

/** Null means unknown, never zero. */
export function remainingPercent(item: UsageItem): number | null {
  if (item.kind !== 'quota' || isCount(item) || item.value === null) return null;
  const remaining = item.direction === 'used' ? 100 - item.value : item.value;
  return Math.round(remaining * 100) / 100;
}

export function isLow(item: UsageItem): boolean {
  const remaining = remainingPercent(item);
  return remaining !== null ? remaining <= LOW_PERCENT : item.value === 0;
}

export function isOld(item: UsageItem, now: number): boolean {
  return (
    item.value !== null &&
    (item.observed === null ||
      now - Date.parse(item.observed) > USAGE_FRESH_HOURS * 3_600_000)
  );
}

/** Uses the recorded reset, or "リセットまで6日7時間" relative to the observation. */
export function resetTime(item: UsageItem): number | null {
  if (item.kind !== 'quota') return null;
  if (item.reset !== null) return Date.parse(item.reset);
  if (item.observed === null) return null;
  const match = item.note.match(/リセットまで\s*(?:(\d+)日)?\s*(?:(\d+)時間)?\s*(?:(\d+)分)?/);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const minutes =
    Number(match[1] ?? 0) * 1440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return Date.parse(item.observed) + minutes * 60_000;
}

const CLOSED = new Set(['done', 'completed', 'cancelled', 'expired', 'failed']);

/** Blocked requests first, then newest; the board order breaks ties. */
export function openRequests(requests: readonly LoungeRequest[]): readonly LoungeRequest[] {
  const rank = (request: LoungeRequest) =>
    request.status === 'blocked' || request.status === 'waiting_for_user' ? 0 : 1;
  return requests
    .filter((request) => !CLOSED.has(request.status))
    .sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated));
}
