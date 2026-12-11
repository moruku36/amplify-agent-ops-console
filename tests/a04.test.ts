import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { JSDOM } from 'jsdom';

import { DEMO_NOW, demoOwnerId, demoSnapshots } from '../src/domain/fixtures.ts';

const repo = fileURLToPath(new URL('../', import.meta.url));
const publicInputs = [
  'package.json', 'vite.config.mjs',
  'public-static/index.html', 'public-static/en/index.html', 'public-static/styles.css',
];

function readDist(root: string) {
  const dist = join(root, 'dist');
  return Object.fromEntries(readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      assert.ok(entry.isFile(), `Unexpected non-file in dist: ${path}`);
      return [path.slice(dist.length + 1), readFileSync(path, 'utf8')];
    }));
}

function build(root: string, env: NodeJS.ProcessEnv = process.env) {
  execFileSync('npm', ['run', 'build'], { cwd: root, env, stdio: 'pipe' });
  return readDist(root);
}

const pages = [
  {
    file: 'index.html', route: '', lang: 'ja', heading: 'データソースの接続状況',
    sourcesHeading: 'データソース', sources: ['タスクボード', '日次残高記録', 'GitHub のラウンジ'],
    status: '未接続', unknown: '確認が必要な項目があるかどうかは分かりません',
    skip: '本文へ移動', nav: '言語', alternate: 'English', otherLang: 'en', otherRoute: 'en/',
  },
  {
    file: 'en/index.html', route: 'en/', lang: 'en', heading: 'Source connections',
    sourcesHeading: 'Data sources', sources: ['Task board', 'Daily balance log', 'GitHub status lounge'],
    status: 'Not connected', unknown: 'we can’t tell whether anything needs attention',
    skip: 'Skip to main content', nav: 'Language', alternate: '日本語', otherLang: 'ja', otherRoute: '',
  },
];

describe('A04 default production artifact', () => {
  let root: string;
  let artifact: Record<string, string>;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'agent-ops-a04-'));
    for (const file of publicInputs) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      copyFileSync(join(repo, file), join(root, file));
    }
    symlinkSync(join(repo, 'node_modules'), join(root, 'node_modules'), 'junction');
    // No repository HTML entry, TS project, src/, fixtures or owner code exists here.
    artifact = build(root);
  });
  after(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it('builds from the public inputs alone and ships only the two pages and local CSS', () => {
    const cssFiles = Object.keys(artifact).filter((file) => /^assets\/styles-[\w-]+\.css$/.test(file));
    assert.equal(cssFiles.length, 1);
    const [cssFile] = cssFiles;
    assert.deepEqual(Object.keys(artifact).sort(), [cssFile, 'en/index.html', 'index.html']);
    assert.doesNotMatch(artifact[cssFile], /@import|url\s*\(|sourceMappingURL/i);
    assert.match(artifact[cssFile], /:focus-visible/);

    const bytes = Object.values(artifact).join('\n');
    assert.doesNotMatch(bytes, /(?:https?|wss?):\/\/|sourceMappingURL/i);
    for (const marker of [
      DEMO_NOW, demoOwnerId, ...Object.values(demoSnapshots).map(({ revision }) => revision),
      ...demoSnapshots.tasks.items.flatMap(({ id, title }) => [id, title]),
      ...demoSnapshots.quotas.items.flatMap(({ id, service }) => [id, service]),
      ...demoSnapshots.status.items.flatMap(({ id, summary }) => [id, summary]),
    ]) {
      assert.ok(!bytes.includes(marker), `Found an A03 fixture marker in dist: ${marker}`);
    }

    for (const page of pages) {
      const { document } = new JSDOM(artifact[page.file]).window;
      const resources = [...document.querySelectorAll('[href], [src], [srcset], [action], [poster]')];
      assert.deepEqual(resources.map(({ tagName }) => tagName), ['LINK', 'A', 'A']);
      const stylesheet = resources[0];
      assert.equal(stylesheet.getAttribute('rel'), 'stylesheet');
      assert.equal(stylesheet.getAttribute('href'), `${page.route ? '../' : './'}${cssFile}`);
      assert.equal(document.querySelector('script, iframe, object, embed, form, style, [style], meta[http-equiv="refresh"]'), null);
      assert.ok([...document.querySelectorAll('*')].every((element) => (
        element.getAttributeNames().every((name) => !name.startsWith('on'))
      )));
      assert.equal(document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
        "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'");
    }
  });

  for (const page of pages) {
    it(`serves three unconnected sources and accessible navigation in ${page.lang}`, async () => {
      const base = 'http://localhost/preview/';
      const { window } = new JSDOM(artifact[page.file], { url: new URL(page.route, base).href });
      const { document } = window;
      const screen = within(document.body);
      assert.equal(document.documentElement.lang, page.lang);
      assert.ok(document.title.includes(page.heading));
      const main = screen.getByRole('main');
      assert.ok(within(main).getByRole('heading', { level: 1, name: page.heading }));
      assert.ok(main.textContent?.includes(page.unknown));
      const region = within(main).getByRole('region', { name: page.sourcesHeading });
      const sources = within(within(region).getByRole('list')).getAllByRole('listitem');
      assert.deepEqual(sources.map((source) => (
        within(source).getByRole('heading', { level: 3 }).textContent
      )), page.sources);
      for (const source of sources) {
        assert.ok(within(source).getByText(page.status, { exact: true }));
        // Only the source label and connection state are present, not a zero or record.
        assert.deepEqual([...source.children].map(({ tagName }) => tagName), ['H3', 'P']);
        assert.equal(source.textContent?.trim().replace(/\s+/g, ' '),
          `${source.firstElementChild?.textContent} ${page.status}`);
      }
      for (const role of ['alert', 'status', 'button', 'table']) {
        assert.equal(screen.queryByRole(role), null);
      }

      const skip = screen.getByRole('link', { name: page.skip });
      assert.equal(skip.getAttribute('href'), `#${main.id}`);
      assert.equal(main.tabIndex, -1);
      const language = within(screen.getByRole('navigation', { name: page.nav }))
        .getByRole<HTMLAnchorElement>('link', { name: page.alternate });
      assert.equal(language.lang, page.otherLang);
      assert.equal(language.hreflang, page.otherLang);
      assert.equal(language.href, new URL(page.otherRoute, base).href);
      const user = userEvent.setup({ document });
      await user.tab();
      assert.equal(document.activeElement, skip);
      await user.tab();
      assert.equal(document.activeElement, language);
      window.close();
    });
  }

  it('ignores public folders and environment values and removes stale output', () => {
    const planted = {
      'index.html': '<!doctype html><title>A04_PROBE_LOCAL_ENTRY</title>',
      'dist-demo/index.html': '<!doctype html><title>A04_PROBE_LOCAL_BUILD</title>',
      'public/private-record.json': 'A04_PROBE_PRIVATE_RECORD',
      'public-static/public/owner-config.json': 'A04_PROBE_OWNER_CONFIG',
      'public-static/public/.env': 'A04_PROBE_COPIED_ENV',
      'dist/assets/stale-demo.js': 'A04_PROBE_STALE_DEMO',
      '.env': 'VITE_A04_ROOT=A04_PROBE_ROOT_ENV',
      'public-static/.env': 'VITE_A04_FILE=A04_PROBE_FILE_ENV',
      'public-static/.env.production.local': 'VITE_A04_MODE=A04_PROBE_MODE_ENV',
    };
    for (const [file, content] of Object.entries(planted)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    }
    const index = join(root, 'public-static/index.html');
    const probe = '    <meta name="env-probe" content="%VITE_A04_ROOT% %VITE_A04_FILE% %VITE_A04_MODE% %VITE_A04_PROCESS%" />\n';
    writeFileSync(index, readFileSync(index, 'utf8').replace('  </head>', `${probe}  </head>`));
    const rebuilt = build(root, { ...process.env, VITE_A04_PROCESS: 'A04_PROBE_PROCESS_ENV' });
    assert.ok(rebuilt['index.html'].includes(probe), 'An environment placeholder was expanded');
    rebuilt['index.html'] = rebuilt['index.html'].replace(probe, '');
    assert.deepEqual(rebuilt, artifact);
  });
});
