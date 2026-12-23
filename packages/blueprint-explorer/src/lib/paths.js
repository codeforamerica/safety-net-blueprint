/**
 * Shared filesystem paths for all explorer build scripts.
 */

import { readdirSync } from 'fs';
import { dirname, basename, join } from 'path';
import { fileURLToPath } from 'url';
import { warnDeprecated } from './flags.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The contracts directory a builder was given. `resolvedDir` is `specDir`'s
 * former name, kept for one release.
 * @param {string} specDir
 * @param {string} [resolvedDir] - deprecated
 * @returns {string}
 */
export function specDirOption(specDir, resolvedDir) {
  if (resolvedDir === undefined) return specDir;
  warnDeprecated('resolvedDir', 'specDir');
  return specDir ?? resolvedDir;
}

/**
 * Where each kind of repository host shows a file, after the repository's
 * address. HEAD is its default branch.
 */
const FILE_VIEWS = { 'github.com': 'blob/HEAD', 'gitlab.com': '-/blob/HEAD', 'bitbucket.org': 'src/HEAD' };

/**
 * A link to where a document is in its package's repository, from its
 * `repository` (blueprint-core's Doc), on the default branch. Null when it's in
 * none, or on a host whose links aren't known.
 *
 * @param {{ repository: { url: string, path: string }|null }} doc
 * @returns {string|null}
 */
export function sourceLink(doc) {
  if (!doc.repository) return null;
  const { url, path } = doc.repository;
  const view = FILE_VIEWS[new URL(url).hostname];
  return view ? `${url}/${view}/${path}` : null;
}

/**
 * The address of the set's own repository, from its blueprint.yaml's
 * `repository` (blueprint-core's Doc), or null when its package.json names none.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {string|null}
 */
export const setRepository = (docs) =>
  docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml')?.repository?.url ?? null;

/**
 * Whether a document is one of its package's own files, rather than one a
 * generator added: a package that names its repository gives each of its
 * files its place there, and a generator's file has none. In a package that
 * names no repository, every file counts as its own.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {(doc: import('@codeforamerica/blueprint-core').Doc) => boolean}
 */
export function ownFiles(docs) {
  const named = new Set(docs.filter((doc) => doc.type === 'package' && doc.repository).map((doc) => doc.package));
  return (doc) => Boolean(doc.repository) || !named.has(doc.package);
}

/** Every HTML page under a folder. */
/** A file's name, from a path or a URL, without its query or fragment: `../a/b.yaml#/x` → `b.yaml`. */
export const fileNameOf = (path) => String(path ?? '').split(/[?#]/)[0].split('/').pop();

export const pagesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return pagesUnder(path);
  return entry.name.endsWith('.html') ? [path] : [];
});
