#!/usr/bin/env node
/**
 * The explorer's site, as a build:validate generator (blueprint.yaml): its
 * pages, made from the build it's given and the set's settings for the
 * explorer (contracts/schemas/explorer-settings.yaml), the same for every
 * environment: the documentation, and what runs the contracts in the page,
 * which blueprint-portal gives environments to from releases (bin/portal.js).
 * Files the settings name, such as pages, are relative to the set's
 * blueprint.yaml.
 *
 * The pages read each other's output as they're built, so they're built in a
 * folder of the generator's own, every file in it returned, and the folder
 * removed. Progress goes to stderr; stdout is the files alone.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { siteFrom } from '../src/site.js';
import { read, filesIn, setFolder } from './files.js';

const { docs, settings } = await read();
const outDir = mkdtempSync(join(tmpdir(), 'blueprint-explorer-'));
try {
  await siteFrom({ docs, config: settings, configDir: setFolder(docs), outDir });
  process.stdout.write(JSON.stringify(filesIn(outDir)));
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
