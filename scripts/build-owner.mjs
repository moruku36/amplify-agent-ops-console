// Builds dist-owner/: the owner dashboard together with the real data it shows.
// Never publish the output anywhere without access control.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

import { parseBoard, parseLounge, parseUsage } from '../src/owner/data.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist-owner');
const sources = { 'board.json': parseBoard, 'usage.json': parseUsage, 'lounge.json': parseLounge };

// Parse before building, so a missing or broken file stops the release. Writing the
// parsed value ships only the fields the dashboard uses.
const data = Object.entries(sources).map(([name, parse]) => [
  name,
  JSON.stringify(parse(JSON.parse(readFileSync(join(root, 'private-data', name), 'utf8')))),
]);

await build({ configFile: join(root, 'vite.owner.config.mjs') });
renameSync(join(output, 'owner.html'), join(output, 'index.html'));
mkdirSync(join(output, 'private-data'));
for (const [name, json] of data) writeFileSync(join(output, 'private-data', name), json);
console.log('dist-owner/ には実データが含まれます。アクセス制限のない場所には置かないでください。');
