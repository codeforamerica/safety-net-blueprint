/**
 * A test set's own files.
 *
 * A folder that isn't a build brings the framework's files along from
 * discover, as contracts someone wrote point at them. A test about what its
 * own few files say looks at those alone.
 */

import { discover } from '../../src/discover.js';

/**
 * @param {string} dir - The test set's folder
 * @param {string} [type] - As discover's
 * @returns {ReturnType<typeof discover>}
 */
export function ownFiles(dir, type) {
  return discover(dir, type).filter((file) => !file.relativePath.startsWith('packages/'));
}
