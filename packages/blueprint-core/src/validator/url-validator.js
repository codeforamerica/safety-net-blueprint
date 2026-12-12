/**
 * URLs two documents in the set both have.
 *
 * A `$ref` names a document by its URL: the `$id` it declares, or else its
 * package's prefix and its path (manifest.js, addressOf). Two documents with
 * one URL, such as two schemas declaring the same `$id`, would leave which one
 * a `$ref` means to load order.
 */

/**
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, object[]>} Errors, keyed by the path of the document each belongs to
 */
export function duplicateUrls(docs) {
  // URL → the documents that have it
  const having = new Map();
  for (const doc of docs) {
    if (!doc.url) continue;
    if (!having.has(doc.url)) having.set(doc.url, []);
    having.get(doc.url).push(doc);
  }

  const errors = new Map();
  for (const [url, same] of having) {
    if (same.length < 2) continue;
    const files = same.map((doc) => doc.relativePath ?? doc.path);
    const message = `${files.join(' and ')} both have the URL ${url}, so a $ref to it could mean either. Give one a different $id.`;
    for (const doc of same) {
      if (!errors.has(doc.path)) errors.set(doc.path, []);
      errors.get(doc.path).push({ rule: 'duplicate-url', message, path: doc.path });
    }
  }
  return errors;
}
