#!/usr/bin/env node
/**
 * Build the Safety Net Blueprint's explorer, which GitHub Pages serves from
 * packages/safety-net-explorer/: the set in its source/ folder, which uses
 * safety-net-contracts and the explorer, built; released for each environment
 * of safety-net-contracts, with the portal settings it keeps for one in its
 * environments/; and the site and the releases put together with
 * blueprint-portal, in the folder, in place of the last one. The set's source
 * stays, apart from the site, so the site's pages never write over their
 * source.
 *
 * Usage:
 *   node scripts/build-safety-net-explorer.js
 */

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(root, 'packages/blueprint-cli/scripts');
const site = join(root, 'packages/safety-net-explorer');
const set = join(site, 'source');
const work = join(root, 'packages/generated/safety-net-explorer');
const environments = join(root, 'packages/safety-net-contracts/environments');

/** What in the folder isn't the site: the set's source, its README, and its install. */
const OWN = new Set(['source', 'README.md', 'node_modules']);

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const ENVIRONMENTS = ['dev-browser', 'dev-localhost'];
run(join(CLI, 'build.js'), [`--spec=${join(set, 'blueprint.yaml')}`, `--out=${join(work, 'build')}`]);
// Each environment from its files: safety-net-contracts' values, and the
// portal settings this set keeps for it, where it has any.
for (const name of ENVIRONMENTS) {
  const portal = join(set, 'environments', name, 'portal.yaml');
  run(join(CLI, 'release.js'), [`--spec=${join(work, 'build')}`, `--out=${join(work, 'release')}`,
    `--env-variables=${join(environments, `${name}.env`)}`, ...(existsSync(portal) ? [`--config=${portal}`] : [])]);
}
run(join(root, 'packages/blueprint-explorer/bin/portal.js'), [`--build=${join(work, 'build')}`, `--out=${join(work, 'portal')}`,
  ...ENVIRONMENTS.map((name) => `--release=${join(work, 'release', name)}`)]);

for (const entry of readdirSync(site)) if (!OWN.has(entry)) rmSync(join(site, entry), { recursive: true, force: true });
cpSync(join(work, 'portal'), site, { recursive: true });
console.log(`\nThe explorer is in ${site}`);
