/**
 * Shared setup functionality for mock server
 * Handles loading specs and seeding databases
 */

import { apiSpecsFromDocs } from './spec-loader.js';
import { discoverApiSpecs } from './spec-discovery.js';
import { seedAllDatabases } from './seeder.js';
import { validateMockData } from './mock-data-validator.js';
import { createInstance, loadContracts } from './instance.js';
import { seedConfigs } from './config-registry.js';
import { discover, load, extract } from '@codeforamerica/blueprint-core';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import yaml from 'js-yaml';
import { graphsOf, unresolvedRulesWarning } from './contract-views.js';
/**
 * Perform setup: load specs and seed databases
 * @param {Object} options - Setup options
 * @param {string} options.specsDir - Path to specs directory (required)
 * @param {boolean} options.verbose - Show detailed output
 * @param {boolean} options.skipValidation - Skip checking the seed data
 * @param {Object} [options.instance] - The mock being set up (instance.js);
 *   one is made for `store` when it isn't given
 * @param {Object} [options.manifest] - With `docs`: the manifest of the build
 *   they come from. A specs directory's own is read from it.
 * @returns {Promise<Object>} Setup result with apiSpecs, summary and the instance
 */
export async function performSetup({ specsDir, seedDir, docs: providedDocs = null, manifest = null, verbose = true, skipValidation = false, store, instance = createInstance({ store }) } = {}) {
  // Documents can arrive already loaded — from a contracts artifact, which is
  // a contract set someone else already walked and parsed (#448). Everything
  // after this point reads `docs` and cannot tell the difference.
  if (!specsDir && !providedDocs) {
    throw new Error('specsDir is required — pass --spec <dir> to specify the spec file or directory, or supply docs');
  }
  // The mock runs a release: built, so its $refs are paths and its overlays
  // applied, and validated by the build and the release. A folder of contracts
  // as written is neither.
  const builtManifest = providedDocs ? manifest : manifestIn(specsDir);
  if (!providedDocs && !builtManifest) {
    throw new Error(
      `${specsDir} isn't a release: it has no .blueprint/manifest.yaml. Build the contracts with blueprint-build, ` +
        'release the build with blueprint-release, and start the mock on the release.',
    );
  }
  seedDir = seedDir || specsDir;
  // Check environment variable for skip validation
  if (process.env.SKIP_VALIDATION === 'true') {
    skipValidation = true;
  }
  if (verbose && providedDocs) {
    console.log(`\nReading ${providedDocs.length} document(s) from the contracts artifact...`);
    console.log('  Validated when the artifact was built; not re-checked here.');
    if (seedDir) console.log(`  Seed:  ${seedDir}`);
  } else if (verbose) {
    console.log('\nDiscovering OpenAPI specifications...');
    console.log(`  Specs: ${specsDir}`);
    if (seedDir !== specsDir) console.log(`  Seed:  ${seedDir}`);
  }

  // One discovery pass for every contract type. This used to be ten walks of
  // the same directory — four loaders each doing their own recursive readdir,
  // plus discover() called separately for compositions, rules, graphs and the
  // policy registry. The loaders are gone; `extract` reads the same facts from
  // documents already in memory.
  // The seed directory's documents belong in the same set: seeding reads
  // mock-data documents through `extract(docs, 'examples')`, so they have to
  // be here rather than discovered separately inside the seeder.
  // A seed directory's documents join an artifact's as they join a folder's.
  const seedDocs = seedDir && seedDir !== specsDir ? discover(seedDir).map(load) : [];
  const docs = providedDocs ? [...providedDocs, ...seedDocs] : [...discover(specsDir).map(load), ...seedDocs];

  // From the documents already loaded, not a second walk of the same tree.
  const apiSpecs = apiSpecsFromDocs(docs);

  // Hand the request validator the set before any route is registered, so a
  // schema that still carries $refs can be resolved against it.
  loadContracts(instance, { docs, apiSpecs, manifest: builtManifest });

  if (apiSpecs.length === 0) {
    throw new Error('No OpenAPI specifications found in specs directory');
  }

  if (verbose) {
    console.log(`✓ Discovered ${apiSpecs.length} API(s):`);
    apiSpecs.forEach(api => console.log(`  - ${api.title} (${api.name})`));
  }

  // Discover state machine contracts
  const stateMachines = extract(docs, 'state-machines');
  if (verbose && stateMachines.length > 0) {
    console.log(`\n✓ Discovered ${stateMachines.length} state machine(s):`);
    stateMachines.forEach(sm => console.log(`  - ${sm.domain}/${sm.object}`));
  }

  // Discover SLA type contracts
  const slaTypes = extract(docs, 'sla-types');
  if (verbose && slaTypes.length > 0) {
    console.log(`\n✓ Discovered ${slaTypes.length} SLA type config(s):`);
    slaTypes.forEach(s => console.log(`  - ${s.domain} (${s.slaTypes.length} type(s))`));
  }

  // Discover composition definitions
  const compositions = extract(docs, 'compositions');
  if (verbose && compositions.length > 0) {
    console.log(`\n✓ Discovered ${compositions.length} composition file(s):`);
    const byPath = new Map(docs.map((d) => [d.path, d]));
    compositions.forEach(c => console.log(`  - ${c.domain} (${Object.keys(byPath.get(c.filePath)?.content?.compositions || {}).length} composition(s))`));
  }

  // Decision graphs are read from the set, not compiled here. resolve wrote
  // one per ruleset beside its rules document, so recompiling produced the
  // identical bytes — and could stop doing so if the two ran under different
  // versions of the compiler.
  const rulesFiles = extract(docs, 'rules');
  const graphs = graphsOf(docs);
  const unresolved = unresolvedRulesWarning(rulesFiles, graphs);
  if (unresolved) console.warn(`\nWarning: ${unresolved}`);
  if (verbose && rulesFiles.length > 0) {
    console.log(`\n✓ Discovered ${rulesFiles.length} rules file(s):`);
    rulesFiles.forEach(r => console.log(`  - ${r.domain} (${r.rulesets.length} ruleset(s))`));
  }

  // Discover metric definition contracts
  const metrics = extract(docs, 'metrics');
  if (verbose && metrics.length > 0) {
    console.log(`\n✓ Discovered ${metrics.length} metric definition(s):`);
    metrics.forEach(m => console.log(`  - ${m.domain} (${m.metrics.length} metric(s))`));
  }

  // Seed databases from example files
  // Seeding was asked for if a seed directory was given — or if the documents
  // were handed over already loaded, which is what a contracts artifact does.
  // An artifact has no seed directory and carries its mock-data documents in
  // the set, so keying off the directory alone left the store empty (#448).
  const summary = seedAllDatabases(docs, store, { seeded: Boolean(seedDir) || providedDocs !== null });

  // Seed config-managed resources (after seedAllDatabases, which clears collections first)
  const configs = extract(docs, 'config');
  seedConfigs(configs, instance, { verbose });

  // Registries are served from the contracts, not stored: every type, every
  // file of it combined. Read here so a duplicate entry id fails at boot.
  const registries = extract(docs, 'registries');

  // Validate seed data against schemas
  if (!skipValidation) {
    // Checked after seeding, against the store, so a record is checked the
    // way it's served: an expanded relationship inlined, as a GET does.
    const seedErrors = validateMockData(docs, apiSpecs, { lookup: (collection, id) => store.findById(collection, id) });
    if (seedErrors.length > 0) {
      const msg = seedErrors
        .map(e => `  ${e.api}${e.key ? ` [${e.key}]` : ''}: ${e.message}`)
        .join('\n');
      throw new Error(`Seed data validation failed:\n${msg}`);
    }
    if (verbose) {
      console.log('✓ Seed data valid');
    }
  }

  return { docs, apiSpecs, stateMachines, slaTypes, metrics, configs, compositions, rulesFiles, graphs, registries, summary, instance };
}


/**
 * Display setup summary
 * @param {Object} summary - Seeding summary
 */
export function displaySetupSummary(summary) {
  console.log('='.repeat(70));
  console.log('Setup Summary:');
  console.log('='.repeat(70));

  for (const [apiName, count] of Object.entries(summary)) {
    console.log(`  ${apiName}: ${count} resources`);
  }
}


/**
 * The manifest of the build in a directory, which blueprint-build writes to
 * `.blueprint/manifest.yaml`; null for a directory that wasn't built.
 *
 * @param {string} dir
 * @returns {object|null}
 */
function manifestIn(dir) {
  const path = join(dir, '.blueprint/manifest.yaml');
  return existsSync(path) ? yaml.load(readFileSync(path, 'utf8')) : null;
}
