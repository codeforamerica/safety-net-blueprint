/**
 * Release a build for one environment: release/release.js's steps, then
 * validation of what they give and, when it passes, packages' release-phase
 * generators, which are commands (generators.js), so it runs in Node. The
 * CLI's release is the caller; it writes what this returns, as the CLI's
 * build writes what `build` returns.
 */

import { release as releaseFor } from './release/release.js';
import { validate } from './validate.js';
import { runGenerators } from './generators.js';
import { setSettings } from './manifest.js';

/**
 * @param {import('../types.js').Doc[]} docs - A build: what build wrote
 * @param {object} [environment] - As release/release.js takes it
 * @returns {import('../types.js').ReleaseResult}
 * @throws {Error} As release/release.js does, and when a release-phase
 *   generator can't run, fails or returns something that isn't an Output
 */
export function release(docs, environment) {
  const released = releaseFor(docs, environment);
  // What release-phase generators make, such as clients, they make from the
  // release, so only from one that passes.
  const validation = validate(released.docs);
  const passed = validation.results.every((result) => result.errors.length === 0);
  const files = passed ? runGenerators(released.docs, 'release', setSettings(docs)) : [];
  return { ...released, validation, files };
}
