/**
 * A build's manifest: which folder of the build holds each package's files,
 * and the URL prefix they're known by, and the build's settings that what
 * runs the contracts needs: how events are named.
 *
 * A build writes it to `.blueprint/manifest.yaml`, the way Vite writes
 * `.vite/manifest.json`, and a contracts artifact carries it as `manifest`. It
 * does three things. It marks the build as built, so `discover` doesn't bring
 * the framework and packages in a second time. It gives the build's files
 * back the URLs they had before the build: a file's URL is the prefix of the
 * most specific folder holding it, followed by its path within that folder.
 * And it says where the system's events are from, so the events the mock
 * sends, a record's created, updated and deleted among them, carry the set's
 * CloudEvents `source`.
 *
 *   events:
 *     source: https://dss.ca.gov/   # the set's events.source, when set
 *   packages:
 *     - name: "@x/documents"
 *       url: https://example.org/documents/
 *       folder: packages/@x/documents
 *
 * The set's own files, when it has a URL prefix, are under folder `.`.
 *
 * Nothing here touches the disk, so a page can use it too.
 */

/** The URL prefix the framework's files are known by. */
export const FRAMEWORK_URL = 'https://blueprint.codeforamerica.org/core/';

/** Where a build keeps its manifest, from the build's root. */
export const MANIFEST_PATH = '.blueprint/manifest.yaml';

/** The folder, in a set and its build, that holds each contract package's files. */
export const PACKAGES_FOLDER = 'packages';

/**
 * Where a package's files sit in a set and its build.
 *
 * @param {string} name - The package's npm name, such as `@x/documents`
 * @returns {string} Such as `packages/@x/documents`
 */
export const packageFolder = (name) => `${PACKAGES_FOLDER}/${name}`;

/**
 * The manifest for a set's documents: one entry for each folder that holds
 * documents with a URL.
 *
 * @param {{ relativePath: string|null, url: string|null }[]} docs
 * @returns {{ packages: { name?: string, url: string, folder: string }[] }}
 */
export function manifestOf(docs) {
  const byFolder = new Map();
  for (const { relativePath, url } of docs) {
    if (!relativePath || !url) continue;
    const folder = folderIn(relativePath);
    if (byFolder.has(folder)) continue;
    const inner = folder === '.' ? relativePath : relativePath.slice(folder.length + 1);
    if (!url.endsWith(inner)) continue;
    const entry = { url: url.slice(0, url.length - inner.length), folder };
    byFolder.set(folder, folder === '.' ? entry : { name: folder.slice(PACKAGES_FOLDER.length + 1), ...entry });
  }
  const packages = [...byFolder.values()].sort((a, b) => a.folder.localeCompare(b.folder));
  return { packages };
}

/**
 * A built document's URL, from the manifest: the `$id` it declares, or else
 * the prefix of the most specific folder holding it, followed by its path
 * within that folder (`addressOf`).
 *
 * @param {{ packages?: { url: string, folder: string }[] }|null|undefined} manifest
 * @param {string|null} relativePath
 * @param {*} [content] - The document's parsed content, for its `$id`
 * @returns {string|null} Null when no folder in the manifest holds it
 */
export function urlFrom(manifest, relativePath, content) {
  if (!manifest || !relativePath) return null;
  let best = null;
  for (const entry of manifest.packages ?? []) {
    const inside = entry.folder === '.' || relativePath.startsWith(`${entry.folder}/`);
    if (inside && (!best || entry.folder.length > best.folder.length || best.folder === '.')) best = entry;
  }
  if (!best) return null;
  return addressOf(best.url + (best.folder === '.' ? relativePath : relativePath.slice(best.folder.length + 1)), content);
}

/**
 * A package file's URL: the `$id` it declares, as JSON Schema identifies a
 * schema, resolved against where the file sits when it's relative; or, when
 * it declares none, where it sits, its package's prefix and its path. Either
 * way a file has one URL, and a `$ref` names it by that.
 *
 * @param {string|null} pathUrl - The package's prefix followed by the file's path
 * @param {*} content - The file's parsed content
 * @returns {string|null} Null for a file outside a package
 */
export function addressOf(pathUrl, content) {
  const id = content?.$id;
  if (!pathUrl || typeof id !== 'string') return pathUrl;
  return new URL(id, pathUrl).href;
}

/**
 * The package folder a path in a set is in, or `.` for the set's own files.
 *
 * @param {string} relativePath - Such as `packages/@x/documents/schemas/a.yaml`
 * @returns {string} Such as `packages/@x/documents`
 */
export function folderIn(relativePath) {
  const parts = relativePath.split('/');
  if (parts[0] !== PACKAGES_FOLDER || parts.length < 3) return '.';
  // A scoped name is two segments: packages/@scope/name/…
  if (parts[1].startsWith('@')) return parts.length > 3 ? parts.slice(0, 3).join('/') : '.';
  return parts.slice(0, 2).join('/');
}
