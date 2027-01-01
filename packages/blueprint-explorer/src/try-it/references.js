/**
 * Following a `$ref` from one document into another, for the try-it panels:
 * what core's `extract(docs, 'references')` says it points at. A set's
 * references are read once and kept for as long as the set is, since a Doc
 * is replaced, never changed.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';

/** @type {WeakMap<object[], Map<string, *>>} */
const bySet = new WeakMap();

/**
 * What a `$ref` in a document points at in another document of the set: the
 * node, or an empty object when it points at nothing the set has.
 *
 * @param {object} doc - The document the ref is in
 * @param {string} ref - The ref, as written
 * @param {object[]} docs - The set
 * @returns {*}
 */
export function followedInto(doc, ref, docs) {
  return followedTo(doc, ref, docs).node;
}

/**
 * What a `$ref` in a document points at in another document of the set, and
 * that document, for following the refs in what it points at from there.
 *
 * @param {object} doc - The document the ref is in
 * @param {string} ref - The ref, as written
 * @param {object[]} docs - The set
 * @returns {{ doc: object|null, node: * }} The node an empty object, and no document, when it points at nothing the set has
 */
export function followedTo(doc, ref, docs) {
  let targets = bySet.get(docs);
  if (!targets) {
    targets = new Map(extract(docs, 'references').map((r) => [`${r.from}\n${r.ref}`, r]));
    bySet.set(docs, targets);
  }
  const found = targets.get(`${doc.path}\n${ref}`);
  return found ? { doc: docs.find((each) => each.path === found.document) ?? null, node: found.target } : { doc: null, node: {} };
}
