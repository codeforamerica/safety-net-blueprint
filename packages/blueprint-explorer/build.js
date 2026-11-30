#!/usr/bin/env node
/**
 * build.js
 *
 * Build an explorer site from a build, every page or one (buildSite).
 *
 * Usage:
 *   node build.js --content=<path> --spec=<path>
 *   node build.js --content=<path> --spec=<path> --only=api-reference
 *
 *   --content   Path to the content package directory (safety-net-explorer or equivalent).
 *               Contains diagram configs and output HTML.
 *   --spec      The build: a folder blueprint-build wrote, with the state's
 *               overlays applied. The pages show its release. (--resolved, its
 *               former name, still works, with a warning.)
 */

import { buildSite } from './src/site.js';
import { scriptFlags } from './src/lib/flags.js';

const flags = scriptFlags('Usage: node build.js --content=<path> --spec=<path> [--only=<page>]', {
  options: { only: { type: 'string' } },
  required: ['content', 'spec'],
});

// --spec is the build; --content is where the site goes, with its config.yaml.
try {
  await buildSite({ builtDir: flags.spec, outDir: flags.content, only: flags.only });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
