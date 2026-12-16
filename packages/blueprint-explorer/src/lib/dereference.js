/**
 * A document of a contract set with every $ref replaced by what it points
 * to, read from the set's other documents rather than from files. A $ref
 * names one by its URL, or by a path relative to the document's place in the
 * set, its `relativePath`, as the build writes its $refs. So the pages
 * follow $refs through the documents they're given, wherever those came from.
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
          return JSON.stringify(found.content);
        },
      },
    },
  };
  return $RefParser.dereference(at(doc), structuredClone(doc.content), options);
}

/** Where the set's documents are placed, for $refs between them to resolve. */
const ROOT = '/contract-set/';
