/**
 * Bundle a spec by replacing every $ref, within the file as well as to
 * another, with what it points to — dereferenced. A circular $ref is left
 * as it is, since it can't be expanded.
 *
 * A $ref to a contract file's URL names an identifier, not an address:
 * nothing is served there. The file is read from disk, found by `discover`
 * from the spec's folder, which brings the framework's files, its schemas
 * among them, which a config schema's `allOf` names. A build has already
 * turned each such ref into a path to its copy, overlays applied, so only a
 * spec bundled straight from its source meets the URLs.
 *
 * Given `spec`, that document is bundled instead of the file, its relative
 * refs resolved as if it were at `specPath`, so a document made in memory
 * needs no file of its own beside the one whose refs it shares.
 *
 * @param {string} specPath - Absolute path to the YAML spec file
 * @param {object} [spec] - A document to bundle in place of the file's, as if at `specPath`
 * @returns {Promise<Object>} The dereferenced spec object with all $refs inlined
 */
import { readFileSync } from 'fs';
import { dirname } from 'path';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import { discover } from '@codeforamerica/blueprint-core';

/** Each file discover finds from a folder, the framework's among them, by its URL: read once a folder. */
const byFolder = new Map();
const filesFrom = (dir) => {
  if (!byFolder.has(dir)) byFolder.set(dir, new Map(discover(dir).filter((file) => file.url).map((file) => [file.url, file.path])));
  return byFolder.get(dir);
};

export async function bundleSpec(specPath, spec) {
  const local = (url) => {
    const file = url.split('#')[0];
    return filesFrom(dirname(specPath)).get(file) ?? null;
  };
  const options = {
    dereference: { circular: 'ignore' },
    resolve: {
      canonical: {
        order: 1,
        canRead: (file) => local(file.url) !== null,
        read: (file) => readFileSync(local(file.url), 'utf8'),
      },
    },
  };
  return spec === undefined ? $RefParser.dereference(specPath, options) : $RefParser.dereference(specPath, structuredClone(spec), options);
}

/**
 * Bundle a document of a contract set in memory, as bundleSpec bundles one on
 * disk: every $ref replaced by what it points to, read from the set's other
 * documents rather than from files. A $ref names one by its URL, or by a path
 * relative to the document, which each Doc's `path` places. So a generator,
 * which gets the set as JSON, bundles from what it was given.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The set it's in
 * @returns {Promise<Object>} The dereferenced document
 * @throws {Error} When a $ref names no document of the set
 */
export async function bundleDoc(doc, docs) {
  const byAddress = new Map(docs.flatMap((d) => [[d.path, d], ...(d.url ? [[d.url, d]] : [])]));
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
  return $RefParser.dereference(doc.path, structuredClone(doc.content), options);
}
