#!/usr/bin/env node
/**
 * Generate JSON Schema files from built OpenAPI specs.
 * Extracts schema definitions from OpenAPI and outputs pure JSON Schema files.
 *
 * Usage:
 *   blueprint-export-schemas --spec=./build --out=./json-schemas
 *   node scripts/export-schemas.js --spec=./build --out=./json-schemas
 *
 * This script:
 * 1. Discovers all OpenAPI spec files in --spec file or directory
 * 2. Extracts components.schemas from each spec
 * 3. Converts OpenAPI 3.1 schemas to JSON Schema Draft 2020-12
 * 4. Outputs individual .json schema files organized by domain
 *
 * Output structure:
 *   {out}/
 *     {domain}/
 *       Application.json
 *       HouseholdMember.json
 *       ...
 *
 * The output directory name is taken from info.x-domain in the spec if present,
 * falling back to the filename slug (e.g. intake from intake-openapi.yaml).
 */

import { writeFileSync, mkdirSync, readdirSync, statSync, realpathSync } from 'fs';
import { isDeepStrictEqual } from 'util';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import { parseFlags } from './lib/flags.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function parseArgs() {
  const flags = parseFlags({
    spec: { type: 'string' },
    out: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  });
  const args = { spec: flags.spec ?? null, out: flags.out ?? null };
  if (flags.help) {
    console.log(`
Usage: blueprint-export-schemas --spec=<file-or-dir> --out=<output-dir>

Options:
  --spec=<file-or-dir>   Path to built spec file or directory (required)
  --out=<dir>            Output directory for JSON Schema files (required)
  --help, -h             Show this help message

Example:
  blueprint-export-schemas --spec=./build --out=./json-schemas
      `);
    process.exit(0);
  }

  if (!args.spec) {
    console.error('Error: --spec parameter is required');
    process.exit(1);
  }

  if (!args.out) {
    console.error('Error: --out parameter is required');
    process.exit(1);
  }

  return args;
}

function discoverSpecs(specsDir) {
  const specs = [];

  try {
    const entries = readdirSync(specsDir, { recursive: true });

    for (const entry of entries) {
      if (!entry.endsWith('-openapi.yaml')) continue;
      const fullPath = join(specsDir, entry);
      specs.push({
        path: fullPath,
        fileSlug: basename(entry, '-openapi.yaml'),
      });
    }
  } catch (err) {
    console.error(`Error reading specs directory: ${err.message}`);
    process.exit(1);
  }

  return specs;
}

async function loadSpec(specPath) {
  try {
    const spec = await $RefParser.dereference(specPath, {
      dereference: { circular: 'ignore' },
    });
    return spec;
  } catch (err) {
    console.error(`Error loading spec ${specPath}: ${err.message}`);
    return null;
  }
}

/**
 * Convert OpenAPI 3.1 schema to JSON Schema Draft 2020-12.
 * OAS 3.1 is already based on JSON Schema 2020-12 — conversion mainly strips
 * OpenAPI-specific keywords that are not valid in pure JSON Schema.
 */
function convertToJsonSchema(schema, schemaName) {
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

function extractSchemas(spec, fileSlug) {
  const schemas = {};

  if (spec.components && spec.components.schemas) {
    for (const [schemaName, schema] of Object.entries(spec.components.schemas)) {
      try {
        schemas[schemaName] = convertToJsonSchema(schema, schemaName);
      } catch (err) {
        console.error(`Error converting schema ${schemaName} from ${fileSlug}: ${err.message}`);
      }
    }
  }

  return schemas;
}

function writeSchemas(schemas, domainName, outDir) {
  const domainDir = join(outDir, domainName);
  mkdirSync(domainDir, { recursive: true });

  let schemasWritten = 0;

  for (const [schemaName, schema] of Object.entries(schemas)) {
    const schemaPath = join(domainDir, `${schemaName}.json`);
    try {
      writeFileSync(schemaPath, JSON.stringify(schema, null, 2));
      schemasWritten++;
    } catch (err) {
      console.error(`Error writing schema ${schemaName}: ${err.message}`);
    }
  }

  return schemasWritten;
}

async function main() {
  const args = parseArgs();

  console.log('Blueprint JSON Schema Generator');
  console.log('================================\n');
  console.log(`Input:            ${args.spec}`);
  console.log(`Output directory: ${args.out}\n`);

  const specs = discoverSpecs(args.spec);
  console.log(`Found ${specs.length} OpenAPI spec file(s)\n`);

  if (specs.length === 0) {
    console.log('No OpenAPI specs found. Exiting.');
    process.exit(0);
  }

  mkdirSync(args.out, { recursive: true });

  let totalSchemasWritten = 0;
  // Each schema written, by domain and name, with the file it came from: a
  // schema name means one thing in its domain, whichever of its files declares it.
  const declared = new Map();

  for (const { path: specPath, fileSlug } of specs) {
    console.log(`Processing ${fileSlug}-openapi.yaml...`);

    const openApiSpec = await loadSpec(specPath);
    if (!openApiSpec) {
      console.log(`  Skipped (failed to load)\n`);
      continue;
    }

    const domainName = openApiSpec.info?.['x-domain'];
    if (!domainName) {
      console.error(`Error: ${fileSlug}-openapi.yaml declares no domain (info.x-domain).`);
      process.exit(1);
    }
    const extracted = extractSchemas(openApiSpec, fileSlug);
    // A schema another of the domain's files declared is written once; one it
    // declared differently is an error naming both.
    const schemas = {};
    for (const [name, schema] of Object.entries(extracted)) {
      const key = `${domainName}/${name}`;
      const earlier = declared.get(key);
      if (!earlier) {
        declared.set(key, { file: specPath, schema });
        schemas[name] = schema;
      } else if (!isDeepStrictEqual(earlier.schema, schema)) {
        console.error(`Error: ${domainName} declares the schema ${name} differently in ${earlier.file} and ${specPath}. A schema name means one thing in its domain.`);
        process.exit(1);
      }
    }
    const schemaCount = Object.keys(schemas).length;

    if (schemaCount === 0) {
      console.log(Object.keys(extracted).length ? `  Its schemas were written from another of ${domainName}'s files\n` : `  No schemas found\n`);
      continue;
    }

    const written = writeSchemas(schemas, domainName, args.out);
    totalSchemasWritten += written;

    console.log(`  Extracted ${schemaCount} schema(s)`);
    console.log(`  Written to ${domainName}/\n`);
  }

  console.log(`Complete! ${totalSchemasWritten} JSON Schema file(s) generated`);
  console.log(`Output: ${args.out}`);
}

export { convertToJsonSchema, parseArgs, discoverSpecs, loadSpec, extractSchemas };

if (import.meta.url === `file://${realpathSync(process.argv[1])}`) {
  main();
}
