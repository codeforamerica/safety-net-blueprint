/**
 * Mock data validator — validates *-mock-data.yaml records against API schemas.
 */

import { extract } from '@codeforamerica/blueprint-core';
import { errorsFrom } from './example-validator.js';
import { extractExpandFields, applyExpand } from './handlers/expand-utils.js';
import { createAjv, registerDocuments, validatorFor } from './schema-registry.js';
import { resourceIndex } from './spec-loader.js';
import { eventDomainOf } from './collection-utils.js';
import { SEEDED_FIELDS } from './seeder.js';
import { resolveTimeTokens } from './time-tokens.js';

/**
 * The mock-data documents in a set, with the API each is named after.
 *
 * Reads them out of `docs` rather than walking the tree for
 * `*-mock-data.yaml`. The documents are already loaded and parsed — walking
 * again read the same files a second time, and meant this could not run at
 * all against a contracts artifact, which has documents but no directory
 * (#448).
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {{ apiName: string, examples: object }[]}
 */
function mockDataDocuments(docs) {
  return docs
    .filter((doc) => doc.type === 'mock-data')
    .map((doc) => ({
      // The filename names the API, as it always did: intake-mock-data.yaml
      // is intake's. Taken from relativePath so it is the same answer whether
      // the document came off disk or out of an artifact.
      apiName: (doc.relativePath ?? doc.path).split('/').pop().replace(/-mock-data\.yaml$/, ''),
      file: doc.relativePath ?? doc.path,
      context: doc.domain,
      // Everything but `domain`, the document's own declaration.
      examples: Object.fromEntries(Object.entries(doc.content ?? {}).filter(([key]) => key !== 'domain')),
    }));
}

/**
 * The properties of a schema that are computed at read time.
 *
 * A seed record is what is *stored*, and an `x-derived` field is never stored
 * — it is evaluated when the record is read. So the record cannot carry one,
 * and the read schema requiring it does not mean the seed is wrong.
 *
 * Walks `allOf` because a read schema is usually a writable base plus the
 * server-managed fields, and the derived ones are in that second branch.
 * `$ref`s are not followed: a derived field is readOnly, so it is declared on
 * the read schema rather than on anything the writable base points at.
 *
 * @param {object} schema
 * @returns {Set<string>}
 */
function derivedProperties(schema) {
  const names = new Set();

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [name, property] of Object.entries(node.properties ?? {})) {
      if (property && typeof property === 'object' && 'x-derived' in property) names.add(name);
    }
    for (const branch of node.allOf ?? []) walk(branch);
  };

  walk(schema);
  return names;
}

/**
 * Check every seeded record against the schema it claims to exemplify.
 *
 * A seed is stored the way the server stores it: a relationship styled
 * `expand` stays under its key (`profileId`), and the related record is
 * inlined (`profile`) only when the record is read. So given `lookup`, the
 * seeded store's, a record is expanded the way a GET expands it, and what's
 * checked is what a client would get.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The contract set
 * @param {object[]} apiSpecs - From `apiSpecsFromDocs`
 * @param {{ lookup?: (collection: string, id: string) => object|null }} [options]
 * @returns {{ api: string, key: string|null, message: string }[]}
 */
export function validateMockData(docs, apiSpecs, { lookup } = {}) {
  const errors = [];

  // Where each schema is declared, rather than the schema object. A record is
  // checked by resolving a validator at that pointer, which is what lets ajv
  // follow a cross-file $ref out of it — a detached schema object carries no
  // base to resolve one against (#448).
  const declaredIn = new Map();
  const derivedIn = new Map();
  const expandIn = new Map();
  const resources = resourceIndex(apiSpecs);
  // Keyed by context and name: a schema name is unique only within a context.
  for (const api of apiSpecs) {
    if (!api.relativePath) continue;
    for (const [name, schema] of Object.entries(api.schemas ?? {})) {
      const id = `${api.domain}/${name}`;
      if (declaredIn.has(id)) continue;
      declaredIn.set(id, api.relativePath);
      derivedIn.set(id, derivedProperties(schema));
      expandIn.set(id, extractExpandFields(schema, api.resolve?.schema, resources, eventDomainOf(api)));
    }
  }

  // Core groups each record under the schema it exemplifies, so the schema to
  // check against is the one it was grouped under. Deriving a schema name
  // from the key looked right and was not: records keyed RegistryPolicy* are
  // `Policy`, so the lookup found nothing and skipped validation in silence.
  const ajv = createAjv();
  registerDocuments(ajv, docs);

  // By context and key, since two contexts may each have a NoteExample1.
  const schemaOf = new Map();
  for (const [context, bySchema] of Object.entries(extract(docs, 'examples'))) {
    for (const [schema, records] of Object.entries(bySchema)) {
      for (const record of records) schemaOf.set(`${context}/${record.key}`, schema);
    }
  }

  // One instant for the whole check, as seeding uses one for the whole set.
  const now = new Date();

  // A domain's mock-data files are pooled into one set of records by key, so
  // a key in two of them keeps only one record, whichever file is read last.
  const fileOf = new Map();

  for (const { apiName, context, examples, file } of mockDataDocuments(docs)) {

    for (const [key, written] of Object.entries(examples)) {
      const other = fileOf.get(`${context}/${key}`);
      if (other !== undefined && other !== file) {
        errors.push({
          api: apiName,
          key,
          message: `is also a key in ${other}, in the same domain (${context}). `
            + 'The domain\'s mock-data files share one set of keys, so one record would replace the other. Rename one of them.',
        });
        continue;
      }
      fileOf.set(`${context}/${key}`, file);
      if (!written || typeof written !== 'object' || Array.isArray(written)) continue;

      // Checked with its `$now` tokens resolved, as the seeder stores it.
      // Checked as written, a token in a date-time field failed the format
      // and the mock refused to start on data it seeds without trouble.
      let value;
      try {
        value = resolveTimeTokens(written, now);
      } catch (error) {
        errors.push({ api: apiName, key, message: error.message });
        continue;
      }

      // Matching no schema is the dangerous case: the record conforms to
      // nothing, is seeded nowhere, and nothing says so. A platform event
      // keyed DomainEventExample1 survived that way while the schema is
      // `Event`.
      const schemaName = schemaOf.get(`${context}/${key}`);
      if (!schemaName) {
        errors.push({
          api: apiName,
          key,
          message: `matches no schema in its context (${context}), so it is seeded nowhere. `
            + 'Name the key after the schema it is an example of.',
        });
        continue;
      }

      const relativePath = declaredIn.get(`${context}/${schemaName}`);
      if (!relativePath) continue;

      const validateFn = validatorFor(ajv, relativePath, `/components/schemas/${schemaName}`);
      if (!validateFn) continue;

      const derived = derivedIn.get(`${context}/${schemaName}`) ?? new Set();

      // A key that points at nothing can't be expanded, so it stays a bare
      // key the read schema doesn't have, and the error would call it an
      // unknown property. Say what's actually wrong instead.
      const expand = lookup ? expandIn.get(`${context}/${schemaName}`) ?? [] : [];
      const dangling = new Set();
      for (const { fkField, collection, resource } of expand) {
        if (value[fkField] && !lookup(collection, value[fkField])) {
          dangling.add(fkField);
          errors.push({ api: apiName, key, message: `/${fkField}: points at no seeded ${resource} (${value[fkField]})` });
        }
      }
      const served = expand.length > 0 ? applyExpand(value, expand, lookup) : value;

      for (const { instancePath, message, missingProperty, unevaluatedProperty } of errorsFrom(validateFn, served)) {
        if (unevaluatedProperty && dangling.has(unevaluatedProperty)) continue;
        // The seed is input; a derived field is output. Requiring one of a
        // record that stores it nowhere fails every seed in the set, which is
        // how the Node server stopped booting on this contract set at all.
        if (missingProperty && derived.has(missingProperty)) continue;
        // The seeder sets these on every record, so the record need not.
        if (missingProperty && !instancePath && SEEDED_FIELDS.includes(missingProperty)) continue;

        errors.push({ api: apiName, key, message: `${instancePath || '/'}: ${message}` });
      }
    }
  }

  return errors;
}
