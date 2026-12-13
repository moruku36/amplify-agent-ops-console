import { parseBoard } from './data.ts';
import type { Board, BoardAgent, BoardStatus, BoardTask } from './data.ts';

const STATUS: Readonly<Record<string, BoardStatus>> = {
  進行中: 'active',
  待ち: 'waiting',
  確認中: 'checking',
};

function fail(what: string): never {
  throw new Error(`タスクボードの形式が変わった可能性があります（${what}）。`);
}
function textOf(parent: ParentNode, selector: string): string {
  return parent.querySelector(selector)?.textContent?.trim() || fail(selector);
}

/** The heading repeats the number of tasks, so a partly read list is rejected. */
function readTasks(card: Element, heading: string): readonly BoardTask[] {
  const section = [...card.querySelectorAll('.section')].find((entry) =>
    textOf(entry, '.section-title').startsWith(heading),
  );
  if (section === undefined) return fail(heading);
  const tasks = [...section.querySelectorAll('.task')].map((task) => {
    const status = textOf(task, '.status');
    return { title: textOf(task, '.task-title'), status: STATUS[status] ?? fail(status) };
  });
  const expected = textOf(section, '.section-title').match(/(\d+)件/);
  return expected !== null && Number(expected[1]) === tasks.length ? tasks : fail(`${heading}の件数`);
}

function nextUpdate(document: ParentNode, observedAt: string): string | undefined {
  const observed = Date.parse(observedAt);
  return [...document.querySelectorAll('.sched-item')]
    .flatMap((item) => item.textContent?.match(/(\d{2}:\d{2})/)?.[1] ?? [])
    .flatMap((slot) => {
      const sameDay = Date.parse(`${observedAt.slice(0, 10)}T${slot}:00+09:00`);
      return [sameDay, sameDay + 86_400_000];
    })
    .filter((time) => time > observed)
    .sort((a, b) => a - b)
    .map((time) => new Date(time).toISOString())[0];
}

export type WaitForBoardOptions = {
  readonly expectedAgentIds: readonly string[];
  readonly sourceUrl: string;
  readonly readSnapshot: (remainingMs: number) => Promise<ParentNode> | ParentNode;
  readonly timeoutMs?: number;
  readonly pollIntervalMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
};

function validateExpectedAgentIds(ids: readonly unknown[]): ReadonlySet<string> {
  const expected = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || id.length === 0 || id.trim() !== id) {
      throw new Error('BOARD_AGENT_IDS の要素は空白でない文字列にしてください。');
    }
    if (expected.has(id)) {
      throw new Error('BOARD_AGENT_IDS に重複した ID があります。');
    }
    expected.add(id);
  }
  return expected;
}

/** Parses BOARD_AGENT_IDS as a JSON array of unique nonblank .agent-badge IDs. */
export function parseBoardAgentIds(raw: string | undefined): readonly string[] {
  if (raw === undefined || raw.trim() === '') {
    throw new Error('BOARD_AGENT_IDS を設定してください（担当 ID の JSON 配列）。');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('BOARD_AGENT_IDS の形式が正しくありません（JSON 配列）。');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('BOARD_AGENT_IDS の形式が正しくありません（JSON 配列）。');
  }
  return [...validateExpectedAgentIds(parsed)];
}

/** Reads the rendered task board page. Throws rather than returning a partial board. */
export function readBoard(
  document: ParentNode,
  sourceUrl: string,
  expectedAgentIds?: readonly string[],
): Board {
  const updated = textOf(document, '#lastUpdated').match(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) JST$/,
  );
  if (updated === null) return fail('最終更新');
  const observedAt = `${updated[1]}T${updated[2]}:00+09:00`;
  if (Number.isNaN(Date.parse(observedAt))) return fail('最終更新');
  const agents = [...document.querySelectorAll('.agent-card')].map((card): BoardAgent => {
    const heading = textOf(card, '.agent-name').match(/^(.+?)\s*（(.+)）$/);
    if (heading === null) return fail('担当名');
    return {
      id: textOf(card, '.agent-badge'),
      name: heading[1] ?? '',
      product: heading[2] ?? '',
      role: textOf(card, '.agent-role').replace(/\s*・\s*/g, '・'),
      current: readTasks(card, '実施中'),
      upcoming: readTasks(card, 'これから'),
    };
  });
  const seenIds = new Set<string>();
  for (const agent of agents) {
    if (seenIds.has(agent.id)) return fail('担当の重複');
    seenIds.add(agent.id);
  }
  if (expectedAgentIds !== undefined) {
    const expected = validateExpectedAgentIds(expectedAgentIds);
    if (seenIds.size !== expected.size || ![...expected].every((id) => seenIds.has(id))) {
      return fail('担当一覧');
    }
  } else if (agents.length === 0) {
    return fail('担当なし');
  }
  const nextUpdateAt = nextUpdate(document, observedAt);
  return {
    version: 1,
    observedAt,
    ...(nextUpdateAt === undefined ? {} : { nextUpdateAt }),
    sourceUrl,
    agents,
  };
}

/** Polls snapshots within a bounded deadline until the full expected board validates. */
export async function waitForBoard(options: WaitForBoardOptions): Promise<Board> {
  const expectedAgentIds = [...validateExpectedAgentIds(options.expectedAgentIds)];
  const timeoutMs = options.timeoutMs ?? 60_000;
  const pollIntervalMs = options.pollIntervalMs ?? 250;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new RangeError('timeoutMs must be a non-negative finite number.');
  }
  if (!Number.isFinite(pollIntervalMs) || pollIntervalMs <= 0) {
    throw new RangeError('pollIntervalMs must be a positive finite number.');
  }
  const clock = options.now ?? (() => performance.now());
  const wait =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const deadline = clock() + timeoutMs;

  for (;;) {
    const remaining = deadline - clock();
    if (remaining <= 0) break;
    let snapshot: ParentNode;
    try {
      snapshot = await options.readSnapshot(remaining);
    } catch {
      if (clock() >= deadline) break;
      throw new Error('タスクボードの取得に失敗しました。');
    }
    if (clock() > deadline) break;
    try {
      const board = parseBoard(readBoard(snapshot, options.sourceUrl, expectedAgentIds));
      if (clock() > deadline) break;
      return board;
    } catch {
      // Incomplete or invalid snapshot; retry until deadline.
    }
    const remainingAfter = deadline - clock();
    if (remainingAfter <= 0) break;
    await wait(Math.min(pollIntervalMs, remainingAfter));
  }
  throw new Error('時間内にタスクボードを読み込めませんでした。');
}
