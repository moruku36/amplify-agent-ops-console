import type { LoungeGroup, LoungePost, LoungeRequest } from './data';

/** Each agent signs its regular status with its own heading format. */
const AGENTS: readonly { readonly agent: string; readonly heading: RegExp }[] = [
  { agent: 'フワッチ', heading: /MUSE-STATUS-\d{8}-\d{4}/ },
  { agent: 'ドッチー', heading: /DOTS-STATUS-\d{8}-\d{4}/ },
  { agent: 'クロッチ', heading: /\| Kurotchi B\s*$/ },
  { agent: 'トッチー', heading: /トッチーのタスク共有/ },
  { agent: 'イロッチ', heading: /イロッチのタスク共有/ },
];

function headingTime(heading: string): string | null {
  const id = heading.match(/STATUS-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  const plain = heading.match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
  const match = id ?? plain;
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const value = `${year}-${month}-${day}T${hour}:${minute}:00+09:00`;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .trim();
}

/** Keeps only bulleted facts, grouped by the short label line above them. */
export function parseGroups(lines: readonly string[]): readonly LoungeGroup[] {
  const groups: { label: string; items: string[] }[] = [];
  let label = '';
  for (const line of lines) {
    const bullet = line.match(/^[-*] (.+)$/);
    const title = line.match(/^(?:\*\*(.+?)\*\*[:：]?|#{3,} (.+)|([^-\s<].{0,30})[:：])\s*$/);
    if (bullet) {
      const last = groups.at(-1);
      if (last?.label === label) last.items.push(plainText(bullet[1]!));
      else groups.push({ label, items: [plainText(bullet[1]!)] });
    } else if (title) {
      label = plainText(title[1] ?? title[2] ?? title[3]!);
    }
  }
  return groups;
}

/** Finds the newest regular status of each agent across the inbox files. */
export function latestPosts(
  files: readonly { readonly name: string; readonly content: string }[],
  blobUrl: string,
): readonly LoungePost[] {
  const latest = new Map<string, LoungePost>();
  for (const { name, content } of files) {
    const lines = content.split(/\r?\n/);
    const starts = lines.flatMap((line, index) => (line.startsWith('## ') ? [index] : []));
    starts.forEach((start, position) => {
      const heading = lines[start]!;
      const agent = AGENTS.find((entry) => entry.heading.test(heading))?.agent;
      const publishedAt = headingTime(heading);
      if (agent === undefined || publishedAt === null) return;
      const previous = latest.get(agent);
      if (previous && Date.parse(previous.publishedAt) >= Date.parse(publishedAt)) return;
      latest.set(agent, {
        agent,
        publishedAt,
        sourceUrl: `${blobUrl}/${name}?plain=1#L${start + 1}`,
        groups: parseGroups(lines.slice(start + 1, starts[position + 1])),
      });
    });
  }
  return AGENTS.flatMap(({ agent }) => latest.get(agent) ?? []);
}

export function parseRequests(index: string, blobUrl: string): readonly LoungeRequest[] {
  return index.split(/\r?\n/).flatMap((line) => {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const id = cells[0] ?? '';
    if (!/^REQ-\d{8}-\d{3}$/.test(id) || cells.length < 5) return [];
    return [
      {
        id,
        route: cells[1]!,
        // A title may itself contain "|"; the last two cells are fixed.
        title: plainText(cells.slice(2, -2).join(' | ')),
        status: cells.at(-2)!,
        updated: cells.at(-1)!,
        sourceUrl: `${blobUrl}/requests/${id}.md`,
      },
    ];
  });
}
