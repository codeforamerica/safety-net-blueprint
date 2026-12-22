#!/usr/bin/env node
/**
 * blueprint-dereference: a build or a release with every $ref, within a file
 * and across files, replaced by what it points to, for a tool that can't
 * follow a $ref into another file.
 *
 * It reads a folder blueprint-build or blueprint-release wrote and writes a
 * copy of it, each contract dereferenced, so nothing is built a second time
 * and no generator runs again. Its files keep their paths, and the manifest
 * comes along. What generators made for people, in the folder the manifest
 * names (dist), isn't contracts and isn't copied, as a release leaves it out.
 *
 * Usage:
 *   blueprint-dereference --spec=<build or release> --out=<dir>
 */

import { cpSync, existsSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { discover } from '@codeforamerica/blueprint-core';
import { bundleSpec } from './lib/bundle.js';
import { parseFlags } from './lib/flags.js';

const USAGE = `
Write a build or release with every $ref replaced by what it points to.

Usage:
  blueprint-dereference --spec=<dir> --out=<dir>

Options:
  --spec=<dir>   A build or release: a folder blueprint-build or
                 blueprint-release wrote.
  --out=<dir>    Where to write the copy. Anything there is replaced.
  --help         Show this message.

Every $ref, internal or external, is inlined, so each file stands on its own,
for a tool that can't follow a $ref into another file. Every file keeps its
path. What generators made for people, in the build's dist folder, isn't
copied.
`.trim();

/**
 * @param {string} from - A build or release
 * @param {string} to - Where the dereferenced copy goes
 * @returns {Promise<string[]>} The paths of the files dereferenced, within the copy
 * @throws {Error} When `from` isn't a build or release, or `to` is `from`
 */
export async function dereferenceFolder(from, to) {
  const manifestPath = join(from, '.blueprint/manifest.yaml');
  if (!existsSync(manifestPath)) {
    throw new Error(`${from} isn't a build or a release: it has no .blueprint/manifest.yaml. Give a folder blueprint-build or blueprint-release wrote.`);
  }
  if (resolve(to) === resolve(from)) throw new Error('--out has to be a folder other than --spec.');
  const { dist } = yaml.load(readFileSync(manifestPath, 'utf8')) ?? {};
  const forPeople = dist ? resolve(from, dist) : null;
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, filter: (source) => source !== forPeople });

  // Each contract read from the copy, as written, and written back dereferenced.
  const dereferenced = [];
  for (const { relativePath } of discover(to)) {
    const filePath = join(to, relativePath);
    const spec = await bundleSpec(filePath);
    writeFileSync(filePath, yaml.dump(spec, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }));
    dereferenced.push(relativePath);
  }
  return dereferenced;
}

async function main() {
  const flags = parseFlags({
    spec: { type: 'string' },
    out: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  });
  if (flags.help) {
    console.log(USAGE);
    return;
  }
  if (!flags.spec || !flags.out) {
    console.error(`Error: --spec and --out are required.\n\n${USAGE}`);
    process.exit(1);
  }
  const from = resolve(flags.spec);
  if (!existsSync(from) || !statSync(from).isDirectory()) {
    console.error(`Error: --spec is not a folder: ${from}`);
    process.exit(1);
  }
  try {
    const files = await dereferenceFolder(from, resolve(flags.out));
    for (const file of files) console.log(`  ✓ ${file}`);
    console.log(`\nDereferenced ${files.length} file(s) into ${resolve(flags.out)}`);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(resolve(process.argv[1]))) {
  await main();
}
