/**
 * A document of a contract set with every $ref replaced by what it points
 * to, read from the set's other documents rather than from files. A $ref
 * names one by its URL, or by a path relative to the document's place in the
 * set, its `relativePath`, as the build writes its $refs. So the pages
 * follow $refs through the documents they're given, wherever those came from.
 *
 * Each document is read as the pages read every schema with a fixed set of
 * values: as an `enum`, with what each value means beside it, under MEANINGS.
 * A contract that writes its values one by one, a `oneOf` of `const` values
 * each with its `description`, has them listed that way here, from core's
 * model of the document (Doc.model.schemas), so a page reads one shape. Only
 * the pages' copy changes; the contract doesn't.
 */

import $RefParser from '@apidevtools/json-schema-ref-parser';

/**
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The set it's in
 * @returns {Promise<Object>} The dereferenced document
 * @throws {Error} When a $ref names no document of the set
 */
export async function dereferenceDoc(doc, docs) {
  // Each document at its place in the set, under a root of its own.
  const at = (d) => `${ROOT}${d.relativePath}`;
  const byAddress = new Map(docs.flatMap((d) => [[at(d), d], ...(d.url ? [[d.url, d]] : [])]));
  const named = (url) => byAddress.get(decodeURI(url.split('#')[0]).replace(/^file:\/\//, '')) ?? byAddress.get(url.split('#')[0]) ?? null;
  const options = {
    dereference: { circular: 'ignore' },
    resolve: {
      file: false,
      http: false,
      docs: {
        order: 1,
        canRead: true,
        read: (file) => {
          const found = named(file.url);
          if (!found) throw new Error(`${doc.relativePath} refers to ${file.url}, which isn't a document of the set.`);
          return JSON.stringify(readable(found));
        },
      },
    },
  };
  return $RefParser.dereference(at(doc), readable(doc), options);
}

/** Where a schema the pages read keeps what each of its values means, value to meaning. */
export const MEANINGS = 'x-explorer-meanings';

/**
 * A copy of a document's content with each schema of a fixed set of values,
 * as core's model lists them, as an `enum`, and what each value means, when
 * the contract says, under MEANINGS.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @returns {object}
 */
function readable(doc) {
  const content = structuredClone(doc.content);
  for (const [pointer, { values }] of Object.entries(doc.model?.schemas ?? {})) {
    const schema = nodeAt(content, pointer);
    if (!schema || typeof schema !== 'object') continue;
    if (!schema.enum) {
      schema.enum = values.map(({ value }) => value);
      delete schema.oneOf;
    }
    const meanings = Object.fromEntries(values.filter(({ description }) => description).map(({ value, description }) => [String(value), description]));
    if (Object.keys(meanings).length) schema[MEANINGS] = meanings;
  }
  return content;
}

/** What a JSON pointer, `#/components/schemas/Speaker`, names in a document; null when nothing. */
export function nodeAt(content, pointer) {
  let node = content;
  for (const segment of pointer.replace(/^#/, '').split('/').filter(Boolean)) {
    if (node === null || typeof node !== 'object') return null;
    node = node[segment.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return node ?? null;
}

/** Where the set's documents are placed, for $refs between them to resolve. */
const ROOT = '/contract-set/';
