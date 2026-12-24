/**
 * Data seeder - loads example data from YAML files into SQLite
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { storageName } from './collection-utils.js';
import { resolveTimeTokens } from './time-tokens.js';

/**
 * The schema a list response holds, by name.
 *
 * A list wraps its records in `allOf` alongside the shared pagination
 * schema, so the items are not always a direct property.
 *
 * @param {object} listSchema - The list schema, as authored
 * @returns {string|null}
 */
function itemSchemaName(listSchema) {
  if (!listSchema || typeof listSchema !== 'object') return null;

  for (const candidate of [listSchema, ...(listSchema.allOf ?? [])]) {
    const ref = candidate?.properties?.items?.items?.$ref;
    if (ref) return ref.split('/').pop();
  }

  return null;
}

/**
 * Which schema each collection holds, from the contracts.
 *
 * A collection endpoint's list response names the schema its records are, so
 * this is read rather than inferred. `/workflow/queues` is collection
 * `workflow/queues` and holds `Queue` only because its list response says so — no
 * naming convention connects the two, and guessing one is how records went
 * unvalidated.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {Map<string, { context: string, schema: string }>} Collection name
 *   to its API's context and the schema it holds
 */
function collectionSchemas(docs) {
  const byCollection = new Map();

  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const spec = doc.content ?? {};
    const basePath = doc.model.servers[0]?.base ?? '';

    for (const [path, item] of Object.entries(spec.paths ?? {})) {
      // Skip item endpoints, not every path with a parameter: a
      // sub-collection carries its parent's parameter in the middle.
      if (path.endsWith('}') || !item?.get) continue;

      // Kept under the API's domain, as its routes keep it (storageName).
      const collection = storageName(doc.domain ?? basePath.replace(/^\//, ''), path);
      if (!collection || byCollection.get(collection)) continue;

      const listRef = item.get.responses?.['200']?.content?.['application/json']?.schema?.$ref;
      const listName = listRef?.split('/').pop();

      // Every collection is recorded even when no schema can be found for it,
      // because the set is also what gets cleared on boot. A collection left
      // out here would keep stale rows from the previous run.
      byCollection.set(collection, { context: doc.domain, schema: itemSchemaName(spec.components?.schemas?.[listName]) });
    }
  }

  return byCollection;
}

/**
 * The fields the seeder sets on every record, whatever the record says. They
 * are server-managed, so a mock-data record need not carry them, and the
 * validator does not require them.
 */
export const SEEDED_FIELDS = ['createdAt', 'updatedAt'];

/**
 * Seed all databases for all discovered APIs.
 *
 * Records are grouped by collection through core's `extract(docs,
 * 'examples')` — the same call the rest of the pipeline makes — so the server
 * seeds exactly what the pipeline says belongs where. Any *-mock-data.yaml
 * under seedDir joins the pool regardless of its location or name; an example
 * key names its schema, not its file. Only mock data is stored: an API's
 * inline examples only illustrate, and may name records this set doesn't have.
 *
 * @param {Array} apiSpecs - Array of API specification objects, for the set of
 *   collections to clear and report on
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - Every document
 *   in the set, including any mock-data documents. Taking documents rather
 *   than directories is what lets a browser seed from the contracts artifact
 *   (#448); `discover` is a filesystem walk and has no equivalent in a page.
 * @param {Object} store
 * @param {{ seeded?: boolean }} [options] - `seeded: false` clears collections
 *   and leaves them empty, which is what no --seed directory used to mean.
 * @returns {Object} Summary of seeded data
 */
export function seedAllDatabases(docs, store, { seeded = true } = {}) {
  // Core groups the records by the schema each one exemplifies — a fact the
  // documents state. Which collection holds a given schema is this server's
  // business, and the contract answers it: a collection endpoint's list
  // response names the schema its records are. So the naming rule lives here
  // only, in collection-utils, where routing needs it regardless.

  const byContext = extract(docs, 'examples');
  const schemaOf = collectionSchemas(docs);
  const collections = [...schemaOf.keys()];
  const byCollection = Object.fromEntries(
    collections.map((name) => {
      const { context, schema } = schemaOf.get(name);
      return [name, (byContext[context]?.[schema] ?? []).filter((record) => record.source === 'mock-data')];
    })
  );

  for (const name of collections) store.clearAll(name);

  if (!seeded) {
    console.log('\nNo seed data supplied; databases will be empty.');
    return Object.fromEntries(collections.map((name) => [name, 0]));
  }

  console.log('\nSeeding databases...');

  if (collections.every((name) => byCollection[name].length === 0)) {
    console.log('  No *-mock-data.yaml files found; databases will be empty.');
    return Object.fromEntries(collections.map((name) => [name, 0]));
  }

  const summary = {};
  const now = new Date();
  const baseTimestamp = new Date('2024-01-01T00:00:00Z').getTime();

  for (const collectionName of collections) {
    try {
      const resources = byCollection[collectionName] ?? [];

      if (resources.length === 0) {
        summary[collectionName] = 0;
        continue;
      }

      let seededCount = 0;
      for (let i = 0; i < resources.length; i++) {
        try {
          const minutesOffset = (resources.length - 1 - i) * 60000;
          const timestamp = new Date(baseTimestamp + minutesOffset).toISOString();
          const resource = resolveTimeTokens({ ...resources[i].data }, now);
          for (const field of SEEDED_FIELDS) resource[field] = timestamp;
          store.insertResource(collectionName, resource);
          seededCount++;
        } catch (error) {
          console.warn(`  Warning: Could not seed resource ${resources[i].data?.id}: ${error.message}`);
        }
      }

      console.log(`  Seeded ${seededCount} ${collectionName}`);
      summary[collectionName] = seededCount;
    } catch (error) {
      console.warn(`  Warning: Could not seed ${collectionName}: ${error.message}`);
      summary[collectionName] = 0;
    }
  }

  console.log('✓ Database seeding complete\n');
  return summary;
}
