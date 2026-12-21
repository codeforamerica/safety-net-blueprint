#!/usr/bin/env node
/**
 * blueprint-portal: a portal, from a build and its releases (src/portal.js).
 *
 * Usage:
 *   blueprint-portal --build=./build --release=./release/dev --release=./release/prod --out=./portal [--clients=./clients]
 */

import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildPortal } from '../src/portal.js';

const USAGE = `
Put a portal together: the explorer's site from a build, with environments a
reader switches between, each from its release.

Usage:
  blueprint-portal --build=<dir> --release=<dir> [--release=<dir>...] --out=<dir> [--clients=<dir>]

Options:
  --build=<dir>    A build blueprint-build wrote, of a set that uses the explorer
  --release=<dir>  A release of that build, by blueprint-release. Repeatable, in
                   the order the reader's menu shows them, the first the default
  --out=<dir>      Where the portal goes. Anything there is replaced.
  --clients=<dir>  The set's TypeScript clients, by blueprint-generate-ts-clients
                   with --http-client=fetch, which the playground's components
                   call. Needed when the explorer's settings turn on the
                   playground.
  -h, --help       Show this message

Each release brings its contracts, its routing (config/routing.yaml) with the
adapters it names, and its portal settings (config/portal.yaml): whether the
page runs the mock, and the OAuth client it signs in as.
`.trim();

let flags;
try {
  ({ values: flags } = parseArgs({
    options: {
      build: { type: 'string' }, release: { type: 'string', multiple: true, default: [] },
      out: { type: 'string' }, clients: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  }));
} catch (error) {
  console.error(`Error: ${error.message}\n\n${USAGE}`);
  process.exit(1);
}
if (flags.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!flags.build || !flags.out) {
  console.error(`Error: --build and --out are required.\n\n${USAGE}`);
  process.exit(1);
}
try {
  const names = await buildPortal({ build: resolve(flags.build), releases: flags.release.map((dir) => resolve(dir)), out: resolve(flags.out), clients: flags.clients && resolve(flags.clients) });
  console.log(`The portal is in ${resolve(flags.out)}, with ${names.join(', ')}.`);
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exit(1);
}
