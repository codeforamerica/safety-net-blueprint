/**
 * The Postman collection of a contract set, as blueprint-generate-postman-collection
 * writes it and the CLI's release-phase generator returns it: one function, so
 * the command and the generator make the same collection.
 */

import { createHash } from 'node:crypto';
import { generate } from '@codeforamerica/blueprint-core';

/** The standard namespace for names that are URLs (RFC 9562, appendix C). */
const URL_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

/**
 * The collection, as Postman's v2.1 format.
 *
 * Its `_postman_id` is a name-based (version 5) UUID of the set's npm name,
 * so every release of a set gives the same ID and Postman recognizes a
 * collection it has imported before. A set whose folder has no package.json
 * has no name, and gets a new ID each time.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - A release
 * @param {{ baseUrl?: string }} [options] - The collection's baseUrl variable
 * @returns {object}
 */
export function postmanCollection(docs, { baseUrl } = {}) {
  const name = docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml')?.package;
  return generate(docs, 'postman', { baseUrl, collectionId: name ? nameUuid(`npm:${name}`) : null });
}

/**
 * A version 5 UUID: the SHA-1 of the namespace's bytes and the name, its
 * version and variant bits set, as RFC 9562 defines it.
 *
 * @param {string} name
 * @returns {string}
 */
function nameUuid(name) {
  const hash = createHash('sha1')
    .update(Buffer.from(URL_NAMESPACE.replace(/-/g, ''), 'hex'))
    .update(name)
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
