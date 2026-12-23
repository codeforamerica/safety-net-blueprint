/**
 * What the explorer's generators share: reading their input, the folder of
 * the set's blueprint.yaml, and a folder's files as a generator returns them.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

/** A generator's input, read from stdin. */
export async function read() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return JSON.parse(text);
}

/**
 * The folder of the set's own blueprint.yaml, at the top of the build, which
 * the files the settings name are relative to.
 *
 * @throws {Error} When the set has none
 */
export function setFolder(docs) {
  const set = docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml');
  if (!set) throw new Error("The Explorer found no blueprint.yaml for the set, which the files its settings name are relative to.");
  return dirname(set.path);
}

/** Every file under a folder, as a generator's files: text as it is, anything else in base64. */
export function filesIn(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
    .map((path) => {
      const bytes = readFileSync(join(dir, path));
      const text = bytes.toString('utf8');
      return Buffer.from(text, 'utf8').equals(bytes) ? { path, content: text } : { path, content: bytes.toString('base64'), encoding: 'base64' };
    });
}
