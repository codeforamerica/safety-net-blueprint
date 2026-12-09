/**
 * Group a contract set's example data by context, then by the schema each
 * record exemplifies.
 *
 * An example key names its schema — `ApplicationMemberExample1` is an
 * `ApplicationMember` — so grouping is a prefix match against the schemas the
 * document declares. Prefixes nest, which is the whole difficulty:
 * `ApplicationMemberExample1` starts with both `Application` and
 * `ApplicationMember`, and only the longer one is right.
 *
 * Keyed by schema rather than by collection deliberately. A collection is the
 * mock server's name for a database, and naming one is a rule that server
 * owns and needs at runtime for routing anyway. Labelling output that way
 * would require the rule here too — and it did, and the two drifted: the
 * seeder matched longest-prefix while Postman took the first match and
 * assigned nested records to their parent as well. A schema is something the
 * document declares, so nothing has to agree about anything.
 *
 * Grouped by context first because a schema name is unique only within one:
 * two packages may each have a `Note`, and each one's records fit its own.
 *
 * Each record says where it's written (`source`): a mock-data file, which the
 * mock stores as a record, or the API's inline `components.examples`, which
 * only illustrate — a package's examples may name records a system using it
 * doesn't have.
 */

import { extractDomain, fileNameOf } from './contract-types.js';
import { extractIndividualResources } from './openapi/utils.js';

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {Record<string, Record<string, Array<{ key: string, name: string, data: object, source: 'mock-data'|'inline' }>>>}
 *   Context, then schema name, to its individual resource examples
 */
export function buildExamples(docs) {
  const byContext = {};

  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const context = doc.domain ?? extractDomain(doc.content);
    // Validation refuses an API that declares no context.
    if (!context) continue;
    const name = fileNameOf(doc.path, '-openapi.yaml');
    const schemas = Object.keys(doc.content?.components?.schemas ?? {});
    const { examples, source } = examplesOf(docs, name, context, doc.content);
    const bySchema = (byContext[context] ??= {});

    for (const schema of schemas) {
      const records = examplesForSchema(examples, schema, schemas).map((record) => ({ ...record, source }));
      if (records.length || !(schema in bySchema)) bySchema[schema] = records;
    }
  }

  return byContext;
}

/**
 * The examples of one schema.
 *
 * @param {Record<string, unknown>} examples - Every example for the API
 * @param {string} schema - The schema to select for
 * @param {string[]} schemas - Every schema on the API, for disambiguation
 * @returns {Array<{ key: string, name: string, data: object }>}
 */
export function examplesForSchema(examples, schema, schemas) {
  const filtered = {};

  for (const [key, value] of Object.entries(examples)) {
    if (!key.startsWith(schema)) continue;

    // The longest matching name wins. Without this a record of
    // `ApplicationMember` is handed to `Application` as well.
    const longest = schemas
      .filter((name) => key.startsWith(name))
      .sort((a, b) => b.length - a.length)[0];

    if (longest === schema) filtered[key] = value;
  }

  return extractIndividualResources(filtered);
}

/**
 * Every example available to match against a collection.
 *
 * Three sources, in precedence order: a seed document named after the API,
 * then the pooled `mock-data` documents of the API's context, then the
 * `components.examples` the spec declares inline. Mock data is pooled across
 * the context rather than read per API, because an example key names its
 * schema, not its file — a record for `application-members` may sit in any of
 * the context's files. The first two are mock data; the inline ones only
 * illustrate.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @param {string} name - API name, the spec's filename stem
 * @param {string} context - The API's context
 * @param {object} spec
 * @returns {{ examples: Record<string, unknown>, source: 'mock-data'|'inline' }}
 */
function examplesOf(docs, name, context, spec) {
  const seed = docs.find((doc) => fileNameOf(doc.path) === `${name}.yaml`);
  if (seed) return { examples: seed.content ?? {}, source: 'mock-data' };

  const pooled = {};
  for (const doc of docs.filter((d) => d.type === 'mock-data' && (d.domain ?? extractDomain(d.content)) === context)) {
    // `domain` and `capability` are the document's own declarations, not records.
    const { domain: _domain, capability: _capability, ...records } = doc.content ?? {};
    Object.assign(pooled, records);
  }
  if (Object.keys(pooled).length > 0) return { examples: pooled, source: 'mock-data' };

  const inline = spec?.components?.examples ?? {};
  return {
    examples: Object.fromEntries(Object.entries(inline).filter(([, ex]) => ex?.value).map(([key, ex]) => [key, ex.value])),
    source: 'inline',
  };
}
