/**
 * try-it/build-mock.js
 *
 * Writes the mock into <contentDir>/mock/, for every page that runs it: Try it
 * on the API reference, the Scenarios page and the playground. It's
 * mock.js, the mock server and what pages read contracts with, defining
 * `BlueprintMock` (built by scripts/build-browser.js), loaded with a classic
 * <script>, so a page works both served over http(s) and opened from disk
 * (`file://`), where it cannot fetch or import a file beside it. The contracts
 * it runs are each environment's, as released (lib/environment-script.js).
 */

import { copyFileSync, existsSync, mkdirSync, rmSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** The bundle scripts/build-browser.js writes. */
const BUNDLE = resolve(__dirname, '../../dist/try-it-mock.js');

/**
 * @param {{ contentDir: string }} opts
 */
export function buildMock({ contentDir }) {
  if (!existsSync(BUNDLE)) {
    throw new Error(`Mock: ${BUNDLE} is missing. Run \`npm run build:browser\` in blueprint-explorer.`);
  }
  const mockDir = join(contentDir, 'mock');
  rmSync(mockDir, { recursive: true, force: true });
  mkdirSync(mockDir, { recursive: true });
  copyFileSync(BUNDLE, join(mockDir, 'mock.js'));
}
