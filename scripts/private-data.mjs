// Shared by the sync scripts. Source addresses are private, so they come from the
// environment or from the last saved file, never from this public repository.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = join(dirname(fileURLToPath(import.meta.url)), '..', 'private-data');

export function sourceUrl(variable, file) {
  let url = process.env[variable];
  if (!url) {
    try {
      url = JSON.parse(readFileSync(join(directory, file), 'utf8')).sourceUrl;
    } catch {
      // Reported below: there is neither a variable nor a saved file.
    }
  }
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    throw new Error(`${variable} に https:// で始まる取得元を設定してください。`);
  }
  return url;
}

/** Replaces the file only after the new content is complete. */
export function save(file, value) {
  mkdirSync(directory, { recursive: true });
  const target = join(directory, file);
  writeFileSync(`${target}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${target}.tmp`, target);
}
