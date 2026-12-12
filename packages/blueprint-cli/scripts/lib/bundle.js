/**
 * Bundle a spec by replacing every $ref, within the file as well as to
 * another, with what it points to — dereferenced. A circular $ref is left
 * as it is, since it can't be expanded.
 *
 * Canonical `https://blueprint.codeforamerica.org/...` refs are identifiers,
 * not addresses — nothing is served there. They are read from disk: `schemas/`
 * from the blueprint's schema directory, which a config schema's `allOf`
 * names, and the framework's contracts by the URLs its blueprint.yaml gives
 * them. A build has already turned each ref to a contract file's URL into a
 * path to its copy, overlays applied, so only a spec bundled straight from its
 * source meets the framework's URLs.
 *
 * @param {string} specPath - Absolute path to the YAML spec file
 * @returns {Promise<Object>} The dereferenced spec object with all $refs inlined
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import { discover, schemasDir, baseContractsDir } from '@codeforamerica/blueprint-core';

const CANONICAL = 'https://blueprint.codeforamerica.org/';

/** The framework's files, by the URL its blueprint.yaml gives each: read once. */
let framework;
const frameworkFiles = () => {
  framework ??= new Map(discover(baseContractsDir).filter((file) => file.url).map((file) => [file.url, file.path]));
  return framework;
};

export async function bundleSpec(specPath) {
  const local = (url) => {
    const file = url.split('#')[0];
    if (frameworkFiles().has(file)) return frameworkFiles().get(file);
    const rest = file.slice(CANONICAL.length);
    if (rest.startsWith('schemas/')) return join(schemasDir, rest.slice('schemas/'.length));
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
