/**
 * Every `$ref` in a contract set that points into another document, with the
 * document it points into and what it points at there:
 * `extract(docs, 'references')`.
 *
 * A Doc lists its own refs (`doc.refs`), and resolves the ones within itself,
 * but following one into another document needs the whole set, so it's a
 * readout of the set rather than something a Doc does. A ref is found by the
 * URL or `$id` it names, as a package's files are, or else by its path
 * relative to the document holding it. Like everything `extract` reads out,
 * it's plain data, the same in Node, in a page, and to a validator or
 * generator in any language.
 *
 * Deliberately free of Node imports, like `ref-lookup.js`, so it works in a
 * page.
 */

import { followRef, indexByRelativePath, pointerInto, splitRef } from './ref-lookup.js';

/**
 * @typedef {object} Reference
 * @property {string} from - The `path` of the document the ref is in
 * @property {string} ref - The ref, as written
 * @property {string|null} document - The `path` of the document it points into; null when that isn't in the set
 * @property {boolean} resolved - Whether what it points at was found
 * @property {*} target - What it points at, or null when not found
 */

/**
 * @param {import('../types.js').Doc[]} docs
 * @returns {Reference[]}
 */
export function readReferences(docs) {
  const byRelativePath = indexByRelativePath(docs);
  const pathByRelativePath = new Map(docs.filter((d) => d.relativePath).map((d) => [d.relativePath, d.path]));
  const byUrl = new Map([
    ...docs.filter((d) => typeof d.content?.$id === 'string').map((d) => [d.content.$id, d]),
    ...docs.filter((d) => d.url).map((d) => [d.url, d]),
  ]);

  const references = [];
  for (const doc of docs) {
    for (const { ref, external } of doc.refs ?? []) {
      if (!external) continue;
      const { file, pointer } = splitRef(ref);
      const addressed = byUrl.get(file);
      if (addressed) {
        const target = pointerInto(addressed.content, pointer);
        references.push({ from: doc.path, ref, document: addressed.path, resolved: target !== undefined, target: target ?? null });
        continue;
      }
      const found = followRef(ref, byRelativePath, doc.relativePath);
      references.push({
        from: doc.path,
        ref,
        document: found ? pathByRelativePath.get(found.relativePath) ?? null : null,
        resolved: Boolean(found),
        target: found?.node ?? null,
      });
    }
  }
  return references;
}
