#!/usr/bin/env node
/**
 * blueprint-scaffold-project: start a blueprint project, the files npm and
 * the blueprint need to find its contracts, so its author writes contracts,
 * not packaging. The same start serves a contract set of one's own and a
 * package others use; a package also gives its files a URL.
 *
 * Usage:
 *   blueprint-scaffold-project --name @org/permits
 *   blueprint-scaffold-project --name @org/permits --url https://example.org/permits/ --out ./permits
 *
 * Writes, in --out (the current folder by default):
 *   blueprint.yaml  sources: [contracts], the URL prefix its files are known
 *                   by when --url is given, and the outputs.generators setting,
 *                   commented out, with its default
 *   package.json    its name, files that publish blueprint.yaml and contracts/,
 *                   and a peer dependency on blueprint-core
 *   contracts/      where its contracts go
 *
 * Refuses to overwrite a blueprint.yaml or package.json that's already there.
 */

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { parseFlags } from './lib/flags.js';

const CORE = '@codeforamerica/blueprint-core';

const HELP = `
blueprint-scaffold-project: start a blueprint project

Writes blueprint.yaml, package.json and a contracts/ folder: the start of a
contract set of your own, or of a package other projects use.

Usage:
  blueprint-scaffold-project --name <npm-name> [--url <prefix>] [--out <dir>]

Options:
  --name <npm-name>  The project's npm package name, such as @your-org/permits.
                     It's how other projects install it and name it as a
                     dependency, and how validation names your checks' findings.
                     Use a scope your organization owns on npm.
  --url <prefix>     Only for a package other projects use: the URL prefix its
                     files are known by, ending in "/", such as
                     https://your-org.example/permits/. Another project's $ref
                     names one of your files by this prefix plus its path under
                     contracts/. It's an identifier, not an address: nothing is
                     fetched from it, so it needn't be a live site, but use a
                     domain your organization controls, so no one else's
                     package claims it. Leave it out for a contract set no one
                     else refers to; you can add it to blueprint.yaml later.
  --out <dir>        Where to write the files. Default: the current folder.
  -h, --help         Show this message.

Examples:
  blueprint-scaffold-project --name @your-org/benefits
  blueprint-scaffold-project --name @your-org/permits --url https://your-org.example/permits/ --out ./permits
`;

/** The blueprint-core versions this CLI works with, as a project's peer dependency: `^0.5.0` → `>=0.5.0`. */
function coreRange() {
  const cli = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return `>=${cli.dependencies[CORE].replace(/^[\^~>=]+/, '')}`;
}

/**
 * Write a new project's files.
 *
 * @param {{ name: string, url?: string, out: string }} options
 * @returns {string[]} The paths it wrote
 * @throws {Error} When an argument is wrong, or a file it would write is already there
 */
export function scaffoldProject({ name, url, out }) {
  if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/.test(name ?? '')) {
    throw new Error(`--name must be an npm package name, such as @your-org/permits; got ${name ?? 'nothing'}.`);
  }
  if (url !== undefined && !/^https?:\/\/[^/]+\/(.*\/)?$/.test(url)) {
    throw new Error(`--url must be a URL prefix ending in "/", such as https://your-org.example/permits/; got ${url}.`);
  }
  const files = { blueprint: join(out, 'blueprint.yaml'), pkg: join(out, 'package.json') };
  for (const path of Object.values(files)) {
    if (existsSync(path)) throw new Error(`${path} is already there; not overwriting it.`);
  }

  mkdirSync(join(out, 'contracts'), { recursive: true });
  writeFileSync(files.blueprint, [
    '$schema: https://blueprint.codeforamerica.org/core/schemas/blueprint-schema.yaml',
    '',
    '# Where the project\'s contracts are.',
    'sources: [contracts]',
    ...(url
      ? ['', '# The URL prefix its files are known by: another project\'s $ref names one', '# by this prefix plus its path under contracts/.', `url: ${url}`]
      : ['', '# For a package other projects use, add the URL prefix its files are known', '# by, such as url: https://your-org.example/permits/']),
    '',
    '# Where packages\' generators put their files in the build, each package\'s',
    '# under its own folder: generated/ unless you choose another. A setting,',
    '# so only for a contract set, not a package other projects use.',
    '# outputs:',
    '#   generators: generated',
    '',
  ].join('\n'));
  writeFileSync(files.pkg, `${JSON.stringify({
    name,
    version: '0.1.0',
    files: ['blueprint.yaml', 'contracts/'],
    peerDependencies: { [CORE]: coreRange() },
  }, null, 2)}\n`);
  return [files.blueprint, files.pkg, join(out, 'contracts/')];
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(resolve(process.argv[1]));
if (isDirectRun) {
  const flags = parseFlags({
    name: { type: 'string' },
    url: { type: 'string' },
    out: { type: 'string', default: '.' },
    help: { type: 'boolean', short: 'h' },
  });
  if (flags.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (!flags.name) {
    console.error('Error: --name is required.');
    console.log(HELP);
    process.exit(1);
  }
  try {
    for (const path of scaffoldProject({ name: flags.name, url: flags.url, out: resolve(flags.out) })) console.log(`Wrote ${path}`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
