/**
 * try-it/build-mock.js
 *
 * Writes the mock into <contentDir>/mock/, for every page that runs it: Try it
 * on the API reference, the Scenarios page and the playground. Two files,
 * each loaded with a classic <script>, so a page works both served over
 * http(s) and opened from disk (`file://`), where it cannot fetch or import a
 * file beside it:
 *
 *   mock.js       the mock server and what pages read contracts with,
 *                 defining `BlueprintMock` (built by scripts/build-browser.js)
 *   contracts.js  the contract set as one artifact, defining
 *                 `BlueprintContracts`, and its version as
 *                 `BlueprintContractsVersion`, so records saved against an
 *                 older build are not restored
 */

import { createHash } from 'crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { discover, generate, load } from '@codeforamerica/blueprint-core';
import { specDirOption } from '../lib/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** The bundle scripts/build-browser.js writes. */
const BUNDLE = resolve(__dirname, '../../dist/try-it-mock.js');

/**
 * @param {{ contentDir: string, specDir: string }} opts - specDir: the build, which the page releases
 */
export function buildMock({ contentDir, specDir, resolvedDir }) {
  specDir = specDirOption(specDir, resolvedDir);
  if (!existsSync(BUNDLE)) {
    throw new Error(`Mock: ${BUNDLE} is missing. Run \`npm run build:browser\` in blueprint-explorer.`);
  }
  const mockDir = join(contentDir, 'mock');
  rmSync(mockDir, { recursive: true, force: true });
  mkdirSync(mockDir, { recursive: true });

  // The build's manifest goes in as it is, so the page's mock names events as
  // the build does.
  const manifestPath = join(specDir, '.blueprint/manifest.yaml');
  const manifest = existsSync(manifestPath) ? yaml.load(readFileSync(manifestPath, 'utf8')) : undefined;
  const json = JSON.stringify(generate(discover(specDir).map(load), 'artifact', { manifest }));
  const version = createHash('sha256').update(json).digest('hex').slice(0, 16);
  writeFileSync(join(mockDir, 'contracts.js'),
    `globalThis.BlueprintContractsVersion = ${JSON.stringify(version)};\nglobalThis.BlueprintContracts = ${json};\n`);
  copyFileSync(BUNDLE, join(mockDir, 'mock.js'));
}
