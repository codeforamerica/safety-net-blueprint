/**
 * Parse one contract file into a Doc.
 *
 * A Doc keeps the parsed document in its native shape under `content` — what
 * was read is what gets written back. Two derived views hang off it, both
 * methods rather than fields:
 *
 *   refs()   an index of every $ref in the document
 *   model()  a normalized view of blueprint-authored types, null otherwise
 *
 * They are computed from `this.content` on every call, which is what makes
 * them safe. A resolve pass produces its next document with `{...doc, content}`,
 * and spread copies these methods but not any value they had already produced
 * — so the derived view always reflects the content it is asked about. Stored
 * as fields they went stale the moment a pass rewrote `content`, and validate
 * silently checked pre-resolution documents.
 *
 * For the same reason these must stay object-literal methods. Spread copies
 * own enumerable properties only, so a class prototype method would vanish on
 * the first pass, and an arrow closing over `content` would capture the value
 * at load time and never update.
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
import { loadReplacementRef } from './overlay/load-ref.js';

/**
 * Read a contract file and build its Doc.
 *
 * Takes what `discover` returned rather than its parts: `path`, `relativePath`,
 * `url`, `package` and `domain` are one thing — the file's identity within the set — so
 * `discover(dir).map(load)` carries all of it through. A bare path is accepted
 * for a file that belongs to no set; `relativePath` is then null, and
 * `generate` rejects such a document rather than guessing at a root.
 *
 * @param {import('../types.js').DiscoveredFile|string} file - What `discover`
 *   returned, or a bare path for a file that belongs to no set
 * @returns {import('../types.js').Doc}
 */
export function load(file) {
  const { path, relativePath = null, url = null, package: packageName = null, domain = null, type: found = null } =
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
 * @returns {object}
 * @throws {Error} When a `$ref` can't be read, naming the overlay and the action
 */
function withRefsRead(overlay, path) {
  if (!Array.isArray(overlay?.actions)) return overlay;
  const actions = overlay.actions.map((action) => {
    const read = { ...action };
    for (const key of ['replace', 'add']) {
      const ref = action?.[key]?.$ref;
      if (typeof ref !== 'string') continue;
      const { value, error } = loadReplacementRef(ref, dirname(path));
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

