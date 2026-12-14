/**
 * URLs two documents in the set both have.
 *
 * A `$ref` names a document by its URL: the `$id` it declares, or else its
 * package's prefix and its path (manifest.js, addressOf). Two documents with
 * one URL, such as two schemas declaring the same `$id`, would leave which one
 * a `$ref` means to load order.
 */

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateUrls({ docs }) {
  // URL → the documents that have it
  const having = new Map();
  for (const doc of docs) {
    if (!doc.url) continue;
    if (!having.has(doc.url)) having.set(doc.url, []);
    having.get(doc.url).push(doc);
  }

  const findings = [];
  for (const [url, same] of having) {
    if (same.length < 2) continue;
    const files = same.map((doc) => doc.relativePath ?? doc.path);
    const message = `${files.join(' and ')} both have the URL ${url}, so a $ref to it could mean either. Give one a different $id.`;
    for (const doc of same) {
      findings.push({ rule: 'duplicate-url', message, path: doc.path });
    }
  }
  return findings;
}
