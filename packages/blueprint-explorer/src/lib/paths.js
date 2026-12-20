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

const LABEL_MAP = {
  'openapi':       'API spec',
  'asyncapi':      'Async API',
  'state-machine': 'State machine',
};

// These suffixes are shown first (in order), everything else is alphabetical after them.
const PRIORITY = ['openapi', 'state-machine'];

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

/**
 * Dynamically discover all resolved source files for a domain slug.
 * Returns [label, filename, href?] tuples — href present when the file is in a
 * repository (sourceLink). Files a generator added aren't sources, and are left out,
 * and so are scenarios, which name the domain's APIs but aren't its contracts.
 * API spec and state machine first, then remaining files alphabetically.
 * annotations-docs is merged into annotations.
 *
 * @param {string} slug          - domain slug, e.g. 'intake'
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - the contract set
 * @param {{ include?: string[], exclude?: string[] }} [opts]
 *   include — only show these suffixes (e.g. ['openapi', 'state-machine']); if omitted, show all
 *   exclude — suffixes to omit (ignored when include is set)
 */
export function specSourcePairs(slug, docs, { include, exclude = [] } = {}) {
  // Every document of the domain, wherever it is in the set.
  const own = ownFiles(docs);
  const byPath = new Map(docs.filter((doc) => own(doc) && doc.type !== 'arazzo').map((doc) => [doc.relativePath, doc]));
  const allRelPaths = [...byPath.keys()]
    .filter(f => typeof f === 'string' && basename(f).startsWith(`${slug}-`) && f.endsWith('.yaml'));

  // Build suffix → relPath map (normalized forward-slash paths for URL use).
  // 'annotations-docs' is normalized to 'annotations'.
  const suffixMap = new Map();
  for (const relPath of allRelPaths) {
    const suffix = basename(relPath).slice(slug.length + 1, -5);
    if (include ? !include.includes(suffix) : exclude.includes(suffix)) continue;
    const normalized = suffix === 'annotations-docs' ? 'annotations' : suffix;
    // Prefer non-docs variant if both exist
    if (normalized === 'annotations' && suffixMap.has('annotations') && suffix !== 'annotations-docs') {
      suffixMap.set(normalized, relPath.replace(/\\/g, '/'));
    } else if (!suffixMap.has(normalized)) {
      suffixMap.set(normalized, relPath.replace(/\\/g, '/'));
    }
  }

  // Priority suffixes first (in declared order), then the rest alphabetically.
  const priorityEntries = PRIORITY.flatMap(p => suffixMap.has(p) ? [[p, suffixMap.get(p)]] : []);
  const restEntries = [...suffixMap.entries()]
    .filter(([s]) => !PRIORITY.includes(s))
    .sort(([a], [b]) => a.localeCompare(b));

  return [...priorityEntries, ...restEntries].map(([suffix, relPath]) => {
    const label = LABEL_MAP[suffix] ?? suffix.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const filename = basename(relPath);
    const href = sourceLink(byPath.get(relPath));
    return href ? [label, filename, href] : [label, filename];
  });
}

/** Every HTML page under a folder. */
export const pagesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return pagesUnder(path);
  return entry.name.endsWith('.html') ? [path] : [];
});
