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
  blueprintFile, contractOverlaysDir, environmentsDir, explorerConfigDir, buildDir, bundledDir, releaseDir,
  contractsArtifact, clientsDir, postmanDir, schemasDir, explorerDir,
} from '../paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(__dirname, '../../blueprint-cli/scripts');

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log('Regenerating blueprint-harness golden outputs...');

console.log('  [1/8] Building contracts...');
run(join(CLI, 'build.js'), [`--spec=${blueprintFile}`, `--overlay=${contractOverlaysDir}`, `--out=${buildDir}`]);

console.log('  [2/8] Releasing the build for dev-localhost...');
// What runs the contracts takes a release, never the build: dev-localhost's,
// which has no overlay, and its addresses from environments/dev-localhost.env,
// the mock server's on this machine. The clients, the Postman collection, the
// schemas and the artifact the mock server's tests boot from come from it,
// and the tests that run the contracts read it.
run(join(CLI, 'release.js'), [`--spec=${buildDir}`, `--out=${releaseDir}`, `--env-variables=${join(environmentsDir, 'dev-localhost.env')}`]);

console.log('  [3/8] Bundling contracts...');
run(join(CLI, 'build.js'), [`--spec=${blueprintFile}`, `--overlay=${contractOverlaysDir}`, `--out=${bundledDir}`, '--bundle']);

console.log('  [4/8] Generating TypeScript clients...');
run(join(CLI, 'generate-ts-clients.js'), [`--spec=${releaseDir}`, `--out=${clientsDir}`]);

console.log('  [5/8] Building explorer...');
// The rules pages copy the engine's browser bundle, which `npm install` builds
// and nothing else rebuilds — so after a change to the engine, the pages ran
// the engine as it was at the last install. generate-artifacts.sh does the
// same before building the safety-net explorer.
run(resolve(__dirname, '../../blueprint-rules-engine/scripts/build-browser.js'), []);
// The same for the mock server the explorer's pages run.
run(resolve(__dirname, '../../blueprint-explorer/scripts/build-browser.js'), []);
// The explorer releases the build itself, for each environment
// explorer/config.yaml lists, so it takes the build.
run(join(CLI, 'build-explorer.js'), [`--spec=${buildDir}`, `--out=${explorerDir}`, `--config=${explorerConfigDir}`]);

console.log('  [6/8] Generating Postman collection...');
run(join(CLI, 'generate-postman-collection.js'), [`--spec=${releaseDir}`, `--out=${join(postmanDir, 'postman-collection.json')}`]);

console.log('  [7/8] Exporting JSON schemas...');
run(join(CLI, 'export-schemas.js'), [`--spec=${releaseDir}`, `--out=${schemasDir}`]);

console.log('  [8/8] Bundling the contract set into one artifact...');
// The contract set as one file, which the mock server's tests boot from.
run(join(CLI, 'bundle-contracts.js'), [`--spec=${releaseDir}`, `--out=${contractsArtifact}`]);

console.log('Done.');


