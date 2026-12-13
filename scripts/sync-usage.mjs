// Saves the balance site's morning report to private-data/usage.json.
import { parseUsage } from '../src/owner/data.ts';
import { save, sourceUrl } from './private-data.mjs';

const site = sourceUrl('USAGE_URL', 'usage.json');
const response = await fetch(new URL('/api/morning', site), {
  cache: 'no-store',
  signal: AbortSignal.timeout(30_000),
});
if (!response.ok) throw new Error(`残高サイトの応答: ${response.status}`);
const usage = parseUsage({ ...(await response.json()), sourceUrl: site });
if (usage.items.length === 0) throw new Error('残高サイトの項目が0件でした。前回のデータを残します。');
save('usage.json', usage);
console.log(`残高\t${usage.items.length}件`);
