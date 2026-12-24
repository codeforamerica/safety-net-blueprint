/**
 * A build's manifest: which folder of the build holds each package's files,
 * the set's own included, and the URL prefix they're known by, and the
 * build's settings that what runs the contracts needs: how events are named.
 *
 * A build writes it to `.blueprint/manifest.yaml`, the way Vite writes
 * `.vite/manifest.json`, and a contracts artifact carries it as `manifest`. It
 * does four things. It marks the build as built, so `discover` doesn't bring
 * the framework and packages in a second time. It gives the build's files
 * back the URLs they had before the build: a file's URL is the prefix of the
 * most specific folder holding it, followed by its path within that folder.
 * It gives them back the package they came from, by its npm name, which a
 * build's folder has no package.json to say, so release can run a package's
 * generators. It gives them back where they are in their package's repository,
 * which the build's folder doesn't say either. And it says where the system's events are from, so the events the mock
 * sends, a record's created, updated and deleted among them, carry the set's
 * CloudEvents `source`.
 *
 *   events:
 *     source: https://example.com/   # the set's events.source, when set
 *   packages:
 *     - name: "@x/set"
 *       folder: .
 *     - name: "@x/documents"
 *       url: https://example.org/documents/
 *       folder: packages/@x/documents
 *       repository:
 *         url: https://github.com/x/documents
 *         directory: ''
 *       sources: [contracts]
 *       generated: [documents-events-asyncapi.yaml]
 *
 * The set's own files are under folder `.`. An entry has a `url` when the
 * package gives its files one, and a `name` when it has one: a set whose
 * folder has no package.json has none. It has a `repository`, its
 * package.json's (read-package.js, repositoryIn), and its `sources`, from its
 * `blueprint.yaml`, when its package.json names one, and `generated`, the
 * files in its folder that the build made, such as a ruleset's graph, which
 * are in no repository. The contracts generators added have none of the
 * three, since they're in no repository either.
 *
 * Nothing here touches the disk, so a page can use it too.
 */

import { settingsOf } from './build/setting-names.js';

/**
 * blueprint-core's npm name: the framework's identity, as an import names it.
 * Code that needs one of the framework's files finds it by this and its path
 * (`docIn`); the URL the files are known by is the framework's
 * `blueprint.yaml`'s to give.
 */
export const FRAMEWORK = '@codeforamerica/blueprint-core';

/** The file that makes a folder a contract package and describes it (read-package.js). */
export const PACKAGE_FILE = 'blueprint.yaml';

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
 * The folder, in a build, that holds the contracts packages' generators add:
 * the set's `outputs.generators` setting, or `generated`.
 *
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @returns {string}
 */
export const generatorsFolder = (outputs) => outputs?.generators ?? 'generated';

/**
 * The folder, in a build or a release, that holds what generators make for
 * people and tools once the contracts pass validation, such as a site or
 * clients: the set's `outputs.dist` setting, or `dist`. Never contracts, so
 * the manifest names it (`dist`), discover leaves it out, and a release
 * doesn't carry the build's.
 *
 * @param {{ dist?: string }} [outputs] - The set's `outputs` setting
 * @returns {string}
 */
export const distFolder = (outputs) => outputs?.dist ?? 'dist';

/**
 * Where what a package's generators add sits in a build (generators.js).
 *
 * @param {{ generators?: string }|undefined} outputs - The set's `outputs` setting
 * @param {string} name - The package's npm name, such as `@x/tools`
 * @returns {string} Such as `generated/@x/tools`
 */
export const generatedFolder = (outputs, name) => `${generatorsFolder(outputs)}/${name}`;

/**
 * The manifest for a set's documents: one entry for each package and the set,
 * from its `blueprint.yaml`, which `discover` returns among them as type
 * `package`, and one for the contracts its generators added, which have the
 * package's URL prefix as its own files do. One with neither a name nor a URL
 * has no entry.
 *
 * @param {{ relativePath: string|null, type: string, content: * }[]} docs
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting,
 *   which says where generators' contracts are
 * @returns {{ packages: { name?: string, url?: string, folder: string, repository?: { url: string, directory: string }, sources?: string[], generated?: string[] }[] }}
 */
export function manifestOf(docs, outputs) {
  const own = docs
    .filter((doc) => doc.type === 'package' && doc.relativePath)
    .map((doc) => {
      const folder = folderIn(doc.relativePath);
      const name = doc.package ?? (folder === '.' ? null : folder.slice(PACKAGES_FOLDER.length + 1));
      const url = typeof doc.content?.url === 'string' ? doc.content.url : null;
      // The package's blueprint.yaml is at its folder in the repository.
      const repository = doc.repository
        ? { repository: { url: doc.repository.url, directory: inRepository(doc.repository.path, '..') }, sources: doc.content?.sources ?? ['.'] }
        : {};
      return { ...(name ? { name } : {}), ...(url ? { url } : {}), folder, ...repository };
    })
    .filter((entry) => entry.name || entry.url);
  const generators = own
    .filter(({ name }) => name && docs.some((doc) => doc.relativePath?.startsWith(`${generatedFolder(outputs, name)}/`)))
    .map(({ name, url }) => ({ name, ...(url ? { url } : {}), folder: generatedFolder(outputs, name) }));
  const manifest = { packages: [...own, ...generators].sort((a, b) => a.folder.localeCompare(b.folder)) };
  // The files in a package's folder that aren't in its repository: what the
  // build made there, such as a ruleset's graph, which has no repository.
  for (const doc of docs) {
    if (doc.repository || doc.type === 'package' || !doc.relativePath) continue;
    const entry = entryFor(manifest, doc.relativePath);
    if (entry?.repository) (entry.generated ??= []).push(within(entry, doc.relativePath));
  }
  for (const entry of manifest.packages) entry.generated?.sort();
  return manifest;
}

/**
 * The set's own blueprint.yaml among the documents: the one in the set's
 * folder, not a package's.
 *
 * @param {{ relativePath: string|null, type: string, content: * }[]} docs
 * @returns {object|undefined} undefined when the set has none
 */
export function setPackage(docs) {
  return docs.find((doc) => doc.type === 'package' && doc.relativePath && folderIn(doc.relativePath) === '.');
}

/**
 * The set's settings, from its own blueprint.yaml (setPackage).
 *
 * @param {{ relativePath: string|null, type: string, content: * }[]} docs
 * @returns {object} `{}` when the set has no blueprint.yaml
 */
export function setSettings(docs) {
  return settingsOf(setPackage(docs)?.content);
}

/**
 * The manifest a build writes for its documents: `manifestOf`'s packages,
 * where events are from, and the folder of what isn't contracts (distFolder). The settings are the set's, as build is given
 * them, or read from its blueprint.yaml (setSettings), so a set made into an
 * artifact without its build's manifest gets the same one.
 *
 * @param {{ relativePath: string|null, type: string, content: * }[]} docs
 * @param {{ events?: { source?: string }, outputs?: { generators?: string, dist?: string } }} [settings]
 * @returns {{ events?: { source: string }, dist: string, packages: object[] }}
 */
export function buildManifest(docs, settings = setSettings(docs)) {
  const source = settings.events?.source ?? null;
  return { ...(source ? { events: { source } } : {}), dist: distFolder(settings.outputs), ...manifestOf(docs, settings.outputs) };
}

/**
 * A built document's URL, from the manifest: the `$id` it declares, or else
 * the prefix of the most specific folder holding it, followed by its path
 * within that folder (`addressOf`). A package's blueprint.yaml describes the
 * package, and has none.
 *
 * @param {{ packages?: { url?: string, folder: string }[] }|null|undefined} manifest
 * @param {{ relativePath: string|null, type?: string, content?: * }} doc
 * @returns {string|null} Null when no folder in the manifest holds it, or the
 *   one that does gives its files no URL
 */
export function urlFrom(manifest, { relativePath, type, content }) {
  if (type === 'package') return null;
  const entry = entryFor(manifest, relativePath);
  if (!entry?.url) return null;
  return addressOf(entry.url + within(entry, relativePath), content);
}

/**
 * The npm name of the package a built document comes from, from the manifest.
 *
 * @param {{ packages?: { name?: string, url?: string, folder: string }[] }|null|undefined} manifest
 * @param {{ relativePath: string|null }} doc
 * @returns {string|null} Null when no entry in the manifest holds it, or the entry has no name
 */
export function packageFrom(manifest, { relativePath }) {
  return entryFor(manifest, relativePath)?.name ?? null;
}

/**
 * Where a built document is in its package's repository, from the manifest:
 * the package's folder there, its source folder, and the document's path
 * within that. A package with several source folders doesn't say which one
 * holds a file, so its files get the package's folder.
 *
 * @param {{ packages?: { folder: string, repository?: { url: string, directory: string }, sources?: string[] }[] }|null|undefined} manifest
 * @param {{ relativePath: string|null, type?: string }} doc
 * @returns {{ url: string, path: string }|null} Null when its entry names no
 *   repository, as for what generators added, or lists it as `generated`,
 *   made by the build
 */
export function repositoryFrom(manifest, { relativePath, type }) {
  const entry = entryFor(manifest, relativePath);
  if (!entry?.repository) return null;
  const { url, directory } = entry.repository;
  if (type === 'package') return { url, path: inRepository(directory, PACKAGE_FILE) };
  const path = within(entry, relativePath);
  if (entry.generated?.includes(path)) return null;
  const sources = entry.sources ?? ['.'];
  return { url, path: sources.length === 1 ? inRepository(directory, sources[0], path) : directory };
}

/** A file's path within the manifest entry's folder holding it. */
const within = (entry, relativePath) => (entry.folder === '.' ? relativePath : relativePath.slice(entry.folder.length + 1));

/**
 * A path in a repository, from its parts, as `/` joins them, without `.`, and
 * with `..` stepping out of the folder before it: ('a/b', '..') gives 'a'.
 *
 * @param {...string} parts
 * @returns {string} '' for the repository's root
 */
export function inRepository(...parts) {
  const path = [];
  for (const part of parts.flatMap((p) => p.split('/'))) {
    if (part === '..') path.pop();
    else if (part && part !== '.') path.push(part);
  }
  return path.join('/');
}

/** The manifest's entry for the most specific folder holding a path. */
function entryFor(manifest, relativePath) {
  if (!manifest || !relativePath) return null;
  let best = null;
  for (const entry of manifest.packages ?? []) {
    const inside = entry.folder === '.' || relativePath.startsWith(`${entry.folder}/`);
    if (inside && (!best || entry.folder.length > best.folder.length || best.folder === '.')) best = entry;
  }
  return best;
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

/**
 * A package's file among the documents, by the package's npm name and the
 * file's path within it: `docIn(docs, FRAMEWORK, 'components/responses.yaml')`.
 * Neither depends on the URL the package gives its files.
 *
 * @param {{ relativePath: string|null, package?: string|null }[]} docs
 * @param {string} packageName
 * @param {string} path - Within the package, as it is within its source folder
 * @returns {*} The document, or undefined when the set has none there
 */
export function docIn(docs, packageName, path) {
  return docs.find((doc) => doc.package === packageName && doc.relativePath && pathIn(doc.relativePath) === path);
}

/** A path in the set, within the package folder holding it. */
function pathIn(relativePath) {
  const folder = folderIn(relativePath);
  return folder === '.' ? relativePath : relativePath.slice(folder.length + 1);
}
