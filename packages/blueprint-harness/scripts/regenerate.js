#!/usr/bin/env node
/**
 * Regenerate all committed golden outputs for blueprint-harness.
 *
 * Usage:
 *   node packages/blueprint-harness/scripts/regenerate.js
 */

import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';
import {
  blueprintFile, contractOverlaysDir, environmentsDir, buildDir, bundledDir, releasesDir, releaseDir,
  contractsArtifact, clientsDir, fetchClientsDir, postmanDir, schemasDir, explorerDir,
} from '../paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(__dirname, '../../blueprint-cli/scripts');

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log('Regenerating blueprint-harness golden outputs...');

console.log('  [1/9] Building the browser bundles...');
// The explorer's site, which the build makes, copies the rules engine's and
// the mock server's browser bundles, which `npm install` builds and nothing
// else rebuilds; so after a change to either, they're built first.
run(resolve(__dirname, '../../blueprint-rules-engine/scripts/build-browser.js'), []);
run(resolve(__dirname, '../../blueprint-explorer/scripts/build-browser.js'), []);

console.log('  [2/9] Building contracts...');
run(join(CLI, 'build.js'), [`--spec=${blueprintFile}`, `--overlay=${contractOverlaysDir}`, `--out=${buildDir}`]);

console.log('  [3/9] Releasing the build for each environment...');
// What runs the contracts takes a release, never the build: dev-localhost's,
// with the mock server's addresses on this machine, is what the clients, the
// Postman collection, the schemas and the mock server's tests come from.
// Each environment's folder gives its values, overlays, routing and portal
// settings, which its release carries.
const ENVIRONMENTS = ['dev-browser', 'dev-browser-hybrid', 'dev-localhost'];
run(join(CLI, 'release.js'), [`--spec=${buildDir}`, `--out=${releasesDir}`,
  ...ENVIRONMENTS.map((name) => `--environment=${join(environmentsDir, name)}`)]);

console.log('  [4/9] Generating TypeScript clients...');
// As the generator makes them by default, and sending with fetch, which the
// portal's playground bundles.
run(join(CLI, 'generate-ts-clients.js'), [`--spec=${releaseDir}`, `--out=${clientsDir}`]);
run(join(CLI, 'generate-ts-clients.js'), [`--spec=${releaseDir}`, `--out=${fetchClientsDir}`, '--http-client=fetch']);

console.log('  [5/9] Putting the explorer\'s portal together...');
// The build's site, with every environment, each from its release, the first
// the default; and the clients its playground's components call, which the
// page points at its mock.
run(resolve(__dirname, '../../blueprint-explorer/bin/portal.js'), [`--build=${buildDir}`, `--out=${explorerDir}`,
  ...ENVIRONMENTS.map((name) => `--release=${join(releasesDir, name)}`), `--clients=${fetchClientsDir}`]);

console.log('  [6/9] Dereferencing the build...');
// The build with every $ref inlined, for tools that can't follow one into
// another file, made from the build rather than by building again.
run(join(CLI, 'dereference.js'), [`--spec=${buildDir}`, `--out=${bundledDir}`]);

console.log('  [7/9] Generating Postman collection...');
run(join(CLI, 'generate-postman-collection.js'), [`--spec=${releaseDir}`, `--out=${join(postmanDir, 'postman-collection.json')}`]);

console.log('  [8/9] Exporting JSON schemas...');
run(join(CLI, 'export-schemas.js'), [`--spec=${releaseDir}`, `--out=${schemasDir}`]);

console.log('  [9/9] Bundling the contract set into one artifact...');
// The contract set as one file, which the mock server's tests boot from.
run(join(CLI, 'bundle-contracts.js'), [`--spec=${releaseDir}`, `--out=${contractsArtifact}`]);

console.log('Done.');


