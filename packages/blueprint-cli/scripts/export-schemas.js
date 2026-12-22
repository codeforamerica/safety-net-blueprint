#!/usr/bin/env node
/**
 * Generate JSON Schema files from built OpenAPI specs.
 * Extracts schema definitions from OpenAPI and outputs pure JSON Schema files.
 *
 * Usage:
 *   blueprint-export-schemas --spec=./build --out=./json-schemas
 *   node scripts/export-schemas.js --spec=./build --out=./json-schemas
 *
 * This script reads the contract set at --spec, a release, and writes what
 * lib/schemas.js makes of it:
 * 1. Extracts components.schemas from each OpenAPI document, its $refs inlined
 * 2. Converts OpenAPI 3.1 schemas to JSON Schema Draft 2020-12
 * 3. Outputs individual .json schema files organized by domain
 *
 * Output structure:
 *   {out}/
 *     {domain}/
 *       Application.json
 *       HouseholdMember.json
 *       ...
 *
 * The output directory name is the document's info.x-domain; a document
 * without one is an error.
 */

import { writeFileSync, mkdirSync, realpathSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { discover, load } from '@codeforamerica/blueprint-core';
import { parseFlags } from './lib/flags.js';
import { convertToJsonSchema, jsonSchemaFiles } from './lib/schemas.js';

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

async function main() {
  const args = parseArgs();

  console.log('Blueprint JSON Schema Generator');
  console.log('================================\n');
  console.log(`Input:            ${args.spec}`);
  console.log(`Output directory: ${args.out}\n`);

  let files;
  try {
    // A full path, as the other commands take it: a $ref is followed from
    // its document's own path, which a relative one leaves to the folder
    // this runs in.
    files = await jsonSchemaFiles(discover(resolve(args.spec)).map(load));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  for (const { path, content } of files) {
    mkdirSync(dirname(join(args.out, path)), { recursive: true });
    writeFileSync(join(args.out, path), content);
  }
  for (const [from, count] of Object.entries(Object.groupBy(files, (file) => file.from))) {
    console.log(`${from}: ${count.length} schema(s)`);
  }

  console.log(`\nComplete! ${files.length} JSON Schema file(s) generated`);
  console.log(`Output: ${args.out}`);
}

export { convertToJsonSchema, parseArgs };

if (import.meta.url === `file://${realpathSync(process.argv[1])}`) {
  main();
}
