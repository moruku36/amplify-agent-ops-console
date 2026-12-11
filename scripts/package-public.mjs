import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync,
  readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fromRepo = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const dist = fromRepo('dist');
const output = fromRepo('dist-public');

function entries(directory) {
  if (!lstatSync(directory).isDirectory()) throw new Error(`Not a real directory: ${directory}`);
  return readdirSync(directory).sort();
}

function expectEntries(directory, expected) {
  const actual = entries(directory);
  if (actual.length !== expected.length || actual.some((name, i) => name !== expected[i])) {
    throw new Error(`Unexpected entries in ${directory}; expected only ${expected.join(', ')}`);
  }
}

function readRegularFile(path) {
  if (!lstatSync(path).isFile()) throw new Error(`Not a regular file: ${path}`);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw new Error(`Not a regular file: ${path}`);
    const bytes = readFileSync(fd);
    if (!bytes.length) throw new Error(`Empty build file: ${path}`);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

function verifyBuild() {
  expectEntries(dist, ['assets', 'en', 'index.html']);
  expectEntries(join(dist, 'en'), ['index.html']);
  const assets = entries(join(dist, 'assets'));
  if (assets.length !== 1 || !/^styles-[\w-]+\.css$/.test(assets[0])) {
    throw new Error('Expected exactly one assets/styles-<hash>.css file in dist');
  }

  const css = `assets/${assets[0]}`;
  const files = new Map([[css, readRegularFile(join(dist, css))]]);
  for (const [page, prefix] of [['index.html', './'], ['en/index.html', '../']]) {
    const bytes = readRegularFile(join(dist, page));
    // Match the stylesheet link emitted by the pinned Vite build.
    if (!bytes.includes(`<link rel="stylesheet" crossorigin href="${prefix}${css}">`)) {
      throw new Error(`Unexpected stylesheet link in ${page}`);
    }
    files.set(page, bytes);
  }
  return files;
}

function packagePublic() {
  const stage = mkdtempSync(fromRepo('.dist-public-'));
  try {
    // Withdraw the old serving path first, without traversing a symlink at that path.
    const previous = join(stage, 'previous');
    try {
      renameSync(output, previous);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    rmSync(previous, { recursive: true, force: true });

    const files = verifyBuild();
    for (const folder of ['assets', 'en']) mkdirSync(join(stage, folder));
    for (const [file, bytes] of files) {
      writeFileSync(join(stage, file), bytes, { flag: 'wx' });
    }
    // Publish the complete tree in one rename, after writing the checked buffers.
    renameSync(stage, output);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

try {
  packagePublic();
  console.log('Staged 3 verified build files in dist-public/.');
} catch (error) {
  console.error(`Public packaging failed: ${error.message}`);
  process.exitCode = 1;
}
