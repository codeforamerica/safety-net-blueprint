#!/usr/bin/env node
/**
 * build-explorer.js
 *
 * Builds the Blueprint Explorer static site by invoking each rendering tool
 * from the @codeforamerica/blueprint-explorer package.
 *
 * Usage:
 *   node scripts/build-explorer.js --spec=<build-dir> --out=<out-dir>
 *   node scripts/build-explorer.js --spec=<path> --out=<path> --config=<config-dir>
 *   node scripts/build-explorer.js --spec=<path> --out=<path> --only=rules-docs
 *
 *   --spec      Path to built contracts directory (output of blueprint-build).
 *               The reference pages show the first environment's release, or
 *               with none listed, the build released with no overlay; each page
 *               applies the environment the reader picks.
 *   --out       Path to the output directory — receives all generated HTML files
 *   --config    Path to the authored configuration directory — contains config.yaml,
 *               and context-map/config/. Defaults to --out.
 *               When different from --out, config files are copied to --out before
 *               building so that tool scripts can find them there.
 *   --authored  Path to authored HTML pages source directory. Defaults to the
 *               blueprint-explorer package's built-in authored/ directory.
 *   --only      Build one section only, then the hub. The section names are the
 *               ones config.yaml's hide takes (blueprint-explorer's
 *               schemas/config.schema.json); a name that isn't one fails with the list.
 */

import { resolve } from 'path';
import { buildSite } from '@codeforamerica/blueprint-explorer';
import { parseFlags } from './lib/flags.js';

const flags = parseFlags({
  spec: { type: 'string' },
  out: { type: 'string' },
  config: { type: 'string' },
  authored: { type: 'string' },
  only: { type: 'string' },
});
const only = flags.only ?? null;

if (!flags.spec || !flags.out) {
  console.error('Usage: node build-explorer.js --spec=<build-dir> --out=<out-dir> [--config=<config-dir>] [--authored=<path>] [--only=<section>]');
  process.exit(1);
}

const builtDir    = resolve(process.cwd(), flags.spec);
const outDir      = resolve(process.cwd(), flags.out);
const configDir   = flags.config ? resolve(process.cwd(), flags.config) : outDir;
const authoredDir = flags.authored ? resolve(process.cwd(), flags.authored) : undefined;

try {
  const { environment } = await buildSite({ builtDir, outDir, configDir, authoredDir, only });
  if (environment) console.log(`Environments: the pages show ${environment}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
