/**
 * `load` in a page: a Doc from content already in hand. Node's `load`
 * (load.js) does this too, and also reads a file when given only its path,
 * which a page can't.
 *
 * It's also how a Doc's content is changed: `load({ ...doc, content })` makes
 * the Doc again, so its `refs` and `model` follow the new content. A copy,
 * `{ ...doc, content }`, would keep the old ones. Every pass in the build and
 * the release makes its next document this way, and so does anything else.
 *
 * Free of Node imports, so the build's passes and `release`, which runs in a
 * page, can use it.
 */

import { toDoc } from './doc.js';

/**
 * @param {{ path?: string, relativePath?: string|null, url?: string|null, package?: string|null, repository?: { url: string, path: string }|null, domain?: string|null, type: string, content: * }} file
 *   A Doc with new content, or a document's fields and its content
 * @returns {import('../types.js').Doc}
 * @throws {Error} When it's given no content, or content without its type
 */
export function load(file) {
  if (file === null || typeof file !== 'object' || file.content === undefined) {
    throw new Error("load: in a page, load makes a Doc from content, as load({ ...doc, content }); reading a file by its path is in Node only, from '@codeforamerica/blueprint-core'.");
  }
  if (!file.type) {
    throw new Error("load: in a page, give the document's type with its content, as a Doc has it; finding a type from the file is in Node only.");
  }
  const { path, relativePath = null, url = null, package: packageName = null, repository = null, domain = null, type, content } = file;
  return toDoc({ path, relativePath, url, package: packageName, repository, domain, type, content });
}
