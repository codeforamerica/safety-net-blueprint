/**
 * Bundle a spec by replacing every $ref, within the file as well as to
 * another, with what it points to — dereferenced. A circular $ref is left
 * as it is, since it can't be expanded.
 *
 * Canonical `https://blueprint.codeforamerica.org/...` refs are identifiers,
 * not addresses — nothing is served there. They are read from disk: `schemas/`
 * from the blueprint's schema directory, which a config schema's `allOf`
 * names, and `base/` from the framework's contracts. A build has already
 * turned each ref to a contract file's URL into a path to its copy, overlays
 * applied, so only a spec bundled straight from its source meets `base/`.
 *
 * @param {string} specPath - Absolute path to the YAML spec file
 * @returns {Promise<Object>} The dereferenced spec object with all $refs inlined
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import { schemasDir, baseContractsDir } from '@codeforamerica/blueprint-core';

const CANONICAL = 'https://blueprint.codeforamerica.org/';

export async function bundleSpec(specPath) {
  const local = (url) => {
    const rest = url.slice(CANONICAL.length).split('#')[0];
    if (rest.startsWith('schemas/')) return join(schemasDir, rest.slice('schemas/'.length));
    if (rest.startsWith('base/')) return join(baseContractsDir, rest.slice('base/'.length));
    return null;
  };
  return $RefParser.dereference(specPath, {
    dereference: { circular: 'ignore' },
    resolve: {
      canonical: {
        order: 1,
        canRead: (file) => file.url.startsWith(CANONICAL) && local(file.url) !== null,
        read: (file) => readFileSync(local(file.url), 'utf8'),
      },
    },
  });
}
