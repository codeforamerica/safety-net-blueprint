/**
 * `generate` in Node: everything the browser's does (generate.js), and
 * `generate(docs, 'generators')`, the files installed packages' generators
 * add once the set is validated (generators.js). That one runs programs,
 * which a page can't, so it's here rather than in the browser's entry.
 */

import { generate as generateAnywhere, positionedOnly } from './generate.js';
import { runGenerators } from './generators.js';

/**
 * @param {import('../types.js').Doc[]} docs
 * @param {'graph'|'postman'|'artifact'|'generators'} type - Which artifact to build
 * @param {object} [options] - Passed to the builder that needs them
 * @returns {*} Whatever that artifact is
 */
export function generate(docs, type, options) {
  if (type === 'generators') return runGenerators(positionedOnly(docs), 'validate');
  return generateAnywhere(docs, type, options);
}
