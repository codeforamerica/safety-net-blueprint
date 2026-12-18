/**
 * The JSON Schema files of a contract set's records, as blueprint-export-schemas
 * writes them, made from documents in memory.
 *
 * Each schema an OpenAPI document declares, its $refs inlined and the
 * OpenAPI keywords JSON Schema doesn't have taken out, as DOMAIN/NAME.json.
 */

import { isDeepStrictEqual } from 'util';
import { basename } from 'path';
import { bundleDoc } from './bundle.js';

/**
 * Convert an OpenAPI 3.1 schema to JSON Schema Draft 2020-12. OAS 3.1 is
 * already based on JSON Schema 2020-12, so this mainly strips the
 * OpenAPI-specific keywords that aren't valid in plain JSON Schema.
 *
 * @param {object} schema
 * @param {string} schemaName
 * @returns {object}
 */
export function convertToJsonSchema(schema, schemaName) {
  const jsonSchema = JSON.parse(JSON.stringify(schema));

  function removeOpenApiKeywords(obj) {
    if (typeof obj !== 'object' || obj === null) return;
    delete obj.discriminator;
    delete obj.xml;
    delete obj.externalDocs;
    delete obj.example;
    delete obj.deprecated;
    for (const key of Object.keys(obj)) {
      if (key.startsWith('x-')) delete obj[key];
    }
    for (const key in obj) {
      if (typeof obj[key] === 'object') removeOpenApiKeywords(obj[key]);
    }
  }

  removeOpenApiKeywords(jsonSchema);
  jsonSchema.$schema = 'https://json-schema.org/draft/2020-12/schema';
  jsonSchema.$id = `#/components/schemas/${schemaName}`;

  return jsonSchema;
}

/**
 * Every schema of the set's OpenAPI documents, as files.
 *
 * A schema name means one thing in its domain, whichever of its documents
 * declares it: one another of the domain's documents declared too is written
 * once, and one declared differently is an error naming both.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - A release
 * @returns {Promise<{ path: string, content: string, from: string }[]>} Each
 *   at DOMAIN/NAME.json, with the document it came from
 * @throws {Error} When a document declares no domain, one of its $refs names
 *   no document of the set, or a domain declares a schema two ways
 */
export async function jsonSchemaFiles(docs) {
  const declared = new Map();
  const files = [];
  for (const doc of docs.filter((d) => basename(d.relativePath ?? '').endsWith('-openapi.yaml'))) {
    const domain = doc.content?.info?.['x-domain'];
    if (!domain) throw new Error(`${doc.relativePath} declares no domain (info.x-domain).`);
    const spec = await bundleDoc(doc, docs);
    for (const [name, schema] of Object.entries(spec.components?.schemas ?? {})) {
      const converted = convertToJsonSchema(schema, name);
      const key = `${domain}/${name}`;
      const earlier = declared.get(key);
      if (!earlier) {
        declared.set(key, { from: doc.relativePath, schema: converted });
        files.push({ path: `${key}.json`, content: JSON.stringify(converted, null, 2), from: doc.relativePath });
      } else if (!isDeepStrictEqual(earlier.schema, converted)) {
        throw new Error(`${domain} declares the schema ${name} differently in ${earlier.from} and ${doc.relativePath}. A schema name means one thing in its domain.`);
      }
    }
  }
  return files;
}
