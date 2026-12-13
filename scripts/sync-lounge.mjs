// Reads the private lounge from a local clone and writes private-data/lounge.json.
// Usage: npm run sync:lounge -- [path to the agent-lounge clone]
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { latestPosts, parseRequests } from '../src/owner/loungeParser.ts';
import { save } from './private-data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const clone = resolve(process.argv[2] ?? join(root, '..', 'agent-lounge'));
const git = (...args) =>
  execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const repository = git('remote', 'get-url', 'origin')
  .trim()
  .replace(/^git@github\.com:/, 'https://github.com/')
  .replace(/\.git$/, '');

// Only the remote-tracking ref is updated; the clone's working tree is untouched.
git('fetch', '--quiet', 'origin', 'main');
const commit = git('rev-parse', 'origin/main').trim();
const show = (path) => git('show', `${commit}:${path}`);
const blobUrl = `${repository}/blob/${commit}`;

const posts = latestPosts(
  ['to-muse.md', 'to-dots.md', 'to-kurotchi.md'].map((name) => ({ name, content: show(name) })),
  blobUrl,
);
const requests = parseRequests(show('requests/INDEX.md'), blobUrl);
if (posts.length === 0 || requests.length === 0) {
  throw new Error('ラウンジの形式が変わった可能性があります。前回のデータを残して中止しました。');
}

save('lounge.json', {
  version: 1,
  fetchedAt: new Date().toISOString(),
  sourceUrl: repository,
  posts,
  requests,
});
for (const post of posts) {
  console.log(`${post.agent}\t${post.publishedAt}\t${post.groups.flatMap((group) => group.items).length}件`);
}
console.log(`依頼\t${requests.length}件`);
