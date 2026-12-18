/**
 * Parse one contract file into a Doc, or make one from content in hand.
 *
 * A Doc keeps the parsed document in its native shape under `content` — what
 * was read is what gets written back. Two derived views sit beside it, as data
 * (doc.js):
 *
 *   refs   every $ref in the document
 *   model  a normalized view of blueprint-authored types, null otherwise
 *
 * They're worked out from the content when the Doc is made, so a pass that
 * changes a document's content makes its next one with `load({ ...doc,
 * content })`, never `{ ...doc, content }`: a copy keeps the old views, and
 * once that left validate silently checking documents as they were before the
 * build. A Doc is frozen, so assigning `doc.content` throws.
 *
 * Standards-defined documents (OpenAPI, AsyncAPI, JSON Schema) are left in
 * their standard shape — every downstream tool already speaks it, and a
 * parallel representation would only need converting back.
 */

import { readFileSync } from 'fs';
import { basename, dirname } from 'path';
import yaml from 'js-yaml';
import { detectType } from './contract-types.js';
import { framework } from './read-package.js';
import { toDoc } from './doc.js';
import { load as loadContent } from './load.browser.js';
import { loadReplacementRef } from './overlay/load-ref.js';

/**
 * Read a contract file and build its Doc, or build one from content in hand.
 *
 * Given `content`, nothing is read: the Doc is made from that content, as
 * `load({ ...doc, content })` makes a document again with new content. Its
 * type is found from the content when it isn't given.
 *
 * Takes what `discover` returned rather than its parts: `path`, `relativePath`,
 * `url`, `package` and `domain` are one thing — the file's identity within the set — so
 * `discover(dir).map(load)` carries all of it through. A bare path is accepted
 * for a file that belongs to no set; `relativePath` is then null, and
 * `generate` rejects such a document rather than guessing at a root.
 *
 * @param {import('../types.js').DiscoveredFile|string|object} file - What `discover`
 *   returned, a bare path for a file that belongs to no set, or a document's
 *   fields with its `content`
 * @returns {import('../types.js').Doc}
 */
export function load(file) {
  if (file !== null && typeof file === 'object' && file.content !== undefined) {
    const type = file.type ?? detectType(basename(file.path ?? file.relativePath ?? ''), file.content, framework().url);
    return loadContent({ ...file, type });
  }
  const { path, relativePath = null, url = null, package: packageName = null, repository = null, domain = null, type: found = null } =
    typeof file === 'string' ? { path: file } : file;

  const content = readYaml(path);
  // The type discover found, which can take the whole set into account.
  const type = found ?? detectType(basename(path), content, framework().url);

  // Reading is this function's whole job; building the Doc belongs to doc.js,
  // which an artifact can reach without a filesystem.
  return toDoc({
    path,
    relativePath,
    url,
    package: packageName,
    repository,
    domain,
    type,
    content: type === 'overlay' ? withRefsRead(content, path) : content,
  });
}

/**
 * An overlay with each `replace` or `add` that's a `$ref` replaced by what it
 * points to, read relative to the overlay's file. The build can't read files,
 * since it runs in a page too, so the file is read here, where the overlay is.
 *
 * @param {object} overlay
 * @param {string} path - The overlay's file
 * @param {(ref: string) => { value: *, error: string|null }} [readRef] - How a
 *   `$ref` is read: from disk, beside the overlay's file, unless the overlay
 *   has none, as a generator's doesn't (generators.js)
 * @returns {object}
 * @throws {Error} When a `$ref` can't be read, naming the overlay and the action
 */
export function withRefsRead(overlay, path, readRef = (ref) => loadReplacementRef(ref, dirname(path))) {
  if (!Array.isArray(overlay?.actions)) return overlay;
  const actions = overlay.actions.map((action) => {
    const read = { ...action };
    for (const key of ['replace', 'add']) {
      const ref = action?.[key]?.$ref;
      if (typeof ref !== 'string') continue;
      const { value, error } = readRef(ref);
      if (error) throw new Error(`${path}: ${error} (action: "${action.description || action.target}")`);
      read[key] = value;
    }
    return read;
  });
  return { ...overlay, actions };
}

/**
 * Parse a YAML file, naming the file when it does not parse.
 *
 * js-yaml's own error gives the line and column but not the file, which in a
 * set of hundreds is the part that matters.
 *
 * @param {string} path - Absolute path to the file
 * @returns {*} The parsed document
 */
export function readYaml(path) {
  try {
    return yaml.load(readFileSync(path, 'utf8'), { schema: yaml.CORE_SCHEMA });
  } catch (err) {
    if (!(err instanceof yaml.YAMLException)) throw err;
    const at = err.mark ? ` (line ${err.mark.line + 1}, column ${err.mark.column + 1})` : '';
    throw new Error(`${path} is not valid YAML: ${err.reason}${at}`, { cause: err });
  }
}

