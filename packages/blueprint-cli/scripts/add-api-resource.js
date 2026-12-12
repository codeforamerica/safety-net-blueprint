#!/usr/bin/env node
/**
 * API Update Tool
 *
 * Adds a new entity (paths, schemas, parameters, tag, examples) to an
 * existing OpenAPI spec.
 *
 * Usage:
 *   npm run api:update -- --name workflow --resource Queue
 *   npm run api:update -- workflow Queue
 *
 * The spec file must already exist (use api:new to create a new one).
 */

import { readFile, writeFile } from 'fs/promises';
import { existsSync, realpathSync } from 'fs';
import { join, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { bundleSpec } from './lib/bundle.js';
import {
  parseArgs,
  toKebabCase,
  toPascalCase,
  generateApiSpec,
} from './scaffold-api.js';
import { frameworkComponents } from './lib/framework.js';

// =============================================================================
// Help
// =============================================================================

function showHelp() {
  console.log(`
API Update Tool

Adds a new entity (paths, schemas, parameters, tag) to an existing OpenAPI spec.

Usage:
  npm run api:update -- --name <api-name> --resource <ResourceName>
  npm run api:update -- <api-name> <ResourceName>

Options:
  -n, --name <name>        API name in kebab-case (e.g., "workflow", "scheduling")
  -r, --resource <name>    Resource name in PascalCase (e.g., "Queue", "Schedule")
  -o, --out <dir>          Directory containing the spec (default: packages/contracts/)
      --ref <dir>          Path to the contracts package root (for correct $ref paths
                           when --out is outside the contracts package)
      --bundle             Replace every $ref, internal or external, with what it
                           points to, so the spec stands alone (a circular one stays)
  -h, --help               Show this help message

Examples:
  npm run api:update -- --name workflow --resource Queue
  npm run api:update -- workflow Queue
  npm run api:update -- --name scheduling --resource Schedule --out /tmp
`);
}

// =============================================================================
// URL prefix detection
// =============================================================================

/**
 * Detect a URL prefix from existing paths.
 *
 * If paths look like "/workflow/tasks", the prefix is "/workflow".
 * If paths look like "/tasks", the prefix is "".
 */
function detectUrlPrefix(existingPaths) {
  const pathKeys = Object.keys(existingPaths);
  if (pathKeys.length === 0) return '';

  // Find the shortest path (collection endpoint, e.g., "/workflow/tasks")
  const shortest = pathKeys.reduce((a, b) =>
    a.split('/').length <= b.split('/').length ? a : b
  );

  const segments = shortest.split('/').filter(Boolean);
  if (segments.length > 1) {
    // Has prefix: everything except the last segment
    return '/' + segments.slice(0, -1).join('/');
  }
  return '';
}

// =============================================================================
// Merge logic
// =============================================================================

/**
 * Merge a new resource into an existing parsed OpenAPI spec.
 *
 * Generates a full spec template for the resource, parses it, and extracts
 * paths/schemas/parameters/tag to merge into the existing spec.
 */
function mergeResource(existingSpec, name, resource, componentsPrefix) {
  const kebabName = toKebabCase(name);

  // Check resource doesn't already exist
  if (existingSpec.components?.schemas?.[resource]) {
    throw new Error(
      `Resource "${resource}" already exists in the spec (found in components.schemas).`
    );
  }

  // Generate a full spec for the new resource and parse it
  const generatedYaml = generateApiSpec(kebabName, resource, componentsPrefix);
  const generatedSpec = yaml.load(generatedYaml);

  // Detect URL prefix from existing paths
  const prefix = detectUrlPrefix(existingSpec.paths || {});

  // Merge tag
  if (!existingSpec.tags) existingSpec.tags = [];
  existingSpec.tags.push(generatedSpec.tags[0]);

  // Merge paths with prefix rewriting
  if (!existingSpec.paths) existingSpec.paths = {};
  for (const [path, pathItem] of Object.entries(generatedSpec.paths)) {
    const prefixedPath = prefix + path;
    existingSpec.paths[prefixedPath] = pathItem;
  }

  // Merge parameters
  if (!existingSpec.components) existingSpec.components = {};
  if (!existingSpec.components.parameters)
    existingSpec.components.parameters = {};
  Object.assign(
    existingSpec.components.parameters,
    generatedSpec.components.parameters
  );

  // Merge schemas
  if (!existingSpec.components.schemas) existingSpec.components.schemas = {};
  Object.assign(
    existingSpec.components.schemas,
    generatedSpec.components.schemas
  );

  // Merge inline examples
  if (generatedSpec.components?.examples) {
    if (!existingSpec.components.examples) existingSpec.components.examples = {};
    Object.assign(
      existingSpec.components.examples,
      generatedSpec.components.examples
    );
  }

  return existingSpec;
}

// =============================================================================
// Main
// =============================================================================

async function main() {
  const options = parseArgs();

  if (options.help) {
    showHelp();
    process.exit(0);
  }

  if (!options.name || !options.resource) {
    console.error('Error: Both --name and --resource are required.\n');
    showHelp();
    process.exit(1);
  }

  const name = toKebabCase(options.name);
  const resource = toPascalCase(options.resource);

  // Output to --out dir, or packages/contracts/ by default
  const contractsDir = resolve(import.meta.dirname, '..');
  const outDir = options.out || contractsDir;
  const specFile = `${name}-openapi.yaml`;
  const specPath = join(outDir, specFile);

  // Spec file must exist
  if (!existsSync(specPath)) {
    console.error(
      `Error: ${specPath} not found. Use api:new to create a new spec.`
    );
    process.exit(1);
  }

  console.log(`\nUpdating API: ${name}`);
  console.log(`Adding resource: ${resource}\n`);

  // Parse existing spec
  const existingContent = await readFile(specPath, 'utf8');
  const existingSpec = yaml.load(existingContent);

  // Compute components prefix for $ref paths (same logic as scaffold-api.js)
  let componentsPrefix = frameworkComponents(outDir);
  if (options.ref) {
    const absComponents = resolve(options.ref, 'components');
    let rel = relative(outDir, absComponents);
    if (!rel.startsWith('.')) rel = './' + rel;
    componentsPrefix = rel;
  }

  // Merge new resource
  mergeResource(existingSpec, name, resource, componentsPrefix);

  // Write updated spec
  const output = yaml.dump(existingSpec, {
    lineWidth: -1,
    noRefs: true,
    quotingType: '"',
    forceQuotes: false
  });
  await writeFile(specPath, output);
  console.log(`  Updated ${specPath}`);

  // Handle bundle
  if (options.bundle) {
    console.log('   Bundling (inlining external $refs)...');
    const bundled = await bundleSpec(specPath);
    const bundledOutput = yaml.dump(bundled, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
      forceQuotes: false
    });
    await writeFile(specPath, bundledOutput);
    console.log(`  ${specPath} (bundled)`);
  }

  console.log(`
Done! Resource "${resource}" added to ${specFile}.

Next steps:
  1. Edit ${specFile} to customize the ${resource} schema
  2. Update the ${resource}Example1 in components/examples with realistic data
  3. Run: npm run mock:seed   # regenerate seed data
  4. Run: npm run validate
`);
}

// Export for testing
export { detectUrlPrefix, mergeResource };

// Run main when executed directly
const isDirectRun =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === realpathSync(resolve(process.argv[1]));
if (isDirectRun) {
  main().catch((error) => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}
