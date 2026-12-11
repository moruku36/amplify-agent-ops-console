import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync,
  rmSync, symlinkSync, writeFileSync,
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
const packager = 'scripts/package-public.mjs';
const publicInputs = [
  'package.json', 'vite.config.mjs', 'firebase.json', packager,
  'public-static/index.html', 'public-static/en/index.html', 'public-static/styles.css',
];

function readFiles(dist: string) {
  return Object.fromEntries(readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      assert.ok(entry.isFile(), `Unexpected non-file in dist: ${path}`);
      return [path.slice(dist.length + 1), readFileSync(path)];
    }));
}

function build(root: string, env: NodeJS.ProcessEnv = process.env) {
  execFileSync('npm', ['run', 'build'], { cwd: root, env, stdio: 'pipe' });
  return Object.fromEntries(Object.entries(readFiles(join(root, 'dist')))
    .map(([file, bytes]) => [file, bytes.toString('utf8')]));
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

  it('stages byte-identical output for project-unbound Hosting with native directory indexes', () => {
    const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
    // No project binding, custom routing rules, hooks or alternate serving roots.
    assert.deepEqual(config, { hosting: { public: 'dist-public', cleanUrls: true, trailingSlash: true } });
    const output = join(root, config.hosting.public);
    mkdirSync(output);
    writeFileSync(join(output, 'stale.html'), 'not for release');
    const built = readFiles(join(root, 'dist'));
    execFileSync('npm', ['run', 'package:public'], { cwd: root, stdio: 'pipe' });
    const staged = readFiles(output);
    assert.deepEqual(staged, built);
    assert.deepEqual(readFiles(join(root, 'dist')), built, 'Packaging must not change the build');

    // Resolve the two directory indexes and their assets offline. No Firebase runtime is used.
    for (const page of pages) {
      const url = new URL(`/${page.route}`, 'https://hosting.invalid');
      const { window } = new JSDOM(staged[`${url.pathname.slice(1)}index.html`].toString(), { url: url.href });
      const document = window.document;
      assert.equal(document.documentElement.lang, page.lang);
      const style = new URL(document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!.href);
      assert.equal(style.origin, url.origin);
      assert.match(style.pathname, /^\/assets\/styles-[\w-]+\.css$/);
      assert.ok(staged[style.pathname.slice(1)].length);
      assert.equal(document.querySelector<HTMLAnchorElement>('a[hreflang]')!.href,
        new URL(`/${page.otherRoute}`, url).href);
      window.close();
    }
  });

  it('withdraws stale output on invalid builds and never follows symlinks', async (t) => {
    const css = Object.keys(artifact).find((file) => file.endsWith('.css'))!;
    const invalid: [string, (dist: string) => void][] = [
      ['missing dist', (dist) => rmSync(dist, { recursive: true })],
      ['missing English page', (dist) => rmSync(join(dist, 'en/index.html'))],
      ['extra hidden file', (dist) => writeFileSync(join(dist, '.env'), 'not for release')],
      ['extra nested entry', (dist) => mkdirSync(join(dist, 'en/extra'))],
      ['extra asset', (dist) => writeFileSync(join(dist, 'assets/demo.js'), 'not for release')],
      ['renamed CSS', (dist) => renameSync(join(dist, css), join(dist, 'assets/other.css'))],
      ['unreferenced hashed CSS', (dist) => renameSync(join(dist, css), join(dist, 'assets/styles-Other.css'))],
      ['directory in place of a file', (dist) => {
        rmSync(join(dist, 'index.html'));
        mkdirSync(join(dist, 'index.html'));
      }],
      ...['.', 'en', 'assets', 'index.html', css].map((entry): [string, (dist: string) => void] => [
        `symlink at dist/${entry}`, (dist) => {
          const path = join(dist, entry);
          const target = join(dirname(dist), 'outside');
          renameSync(path, target);
          symlinkSync(target, path, lstatSync(target).isDirectory() ? 'dir' : 'file');
        },
      ]),
      ['dangling symlink', (dist) => {
        rmSync(join(dist, 'en/index.html'));
        symlinkSync('missing', join(dist, 'en/index.html'));
      }],
    ];

    for (const [name, mutate] of invalid) {
      await t.test(name, (caseTest) => {
        const fixture = mkdtempSync(join(tmpdir(), 'agent-ops-a04-package-'));
        caseTest.after(() => rmSync(fixture, { recursive: true, force: true }));
        const dist = join(fixture, 'dist');
        for (const [file, bytes] of Object.entries(artifact)) {
          mkdirSync(dirname(join(dist, file)), { recursive: true });
          writeFileSync(join(dist, file), bytes);
        }
        const script = join(fixture, packager);
        mkdirSync(dirname(script));
        copyFileSync(join(root, packager), script);
        const output = join(fixture, 'dist-public');
        const previous = join(fixture, 'previous');
        const linkedOutput = name === 'missing dist';
        const stale = linkedOutput ? previous : output;
        mkdirSync(stale);
        writeFileSync(join(stale, 'index.html'), 'stale');
        if (linkedOutput) symlinkSync(previous, output, 'dir');
        mutate(dist);

        const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, /Public packaging failed:/);
        assert.equal(lstatSync(output, { throwIfNoEntry: false }), undefined);
        if (linkedOutput) assert.equal(readFileSync(join(previous, 'index.html'), 'utf8'), 'stale');
        assert.ok(!readdirSync(fixture).some((entry) => entry.startsWith('.dist-public-')));
      });
    }
  });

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
