import type { Board, BoardAgent, BoardStatus, BoardTask } from './data';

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

function nextUpdate(document: Document, observedAt: string): string | undefined {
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

/** Reads the rendered task board page. Throws rather than returning a partial board. */
export function readBoard(document: Document, sourceUrl: string): Board {
  const updated = textOf(document, '#lastUpdated').match(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) JST$/,
  );
  if (updated === null) return fail('最終更新');
  const observedAt = `${updated[1]}T${updated[2]}:00+09:00`;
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
  if (agents.length === 0) return fail('担当なし');
  const nextUpdateAt = nextUpdate(document, observedAt);
  return {
    version: 1,
    observedAt,
    ...(nextUpdateAt === undefined ? {} : { nextUpdateAt }),
    sourceUrl,
    agents,
  };
}
