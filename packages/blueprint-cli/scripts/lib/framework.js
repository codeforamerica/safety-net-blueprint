/**
 * The framework's shared components, at the URL prefix the framework's
 * blueprint.yaml gives its files. `discover` brings the framework's files,
 * its blueprint.yaml among them, from any folder.
 */

import { discover, load } from '@codeforamerica/blueprint-core';

/**
 * @param {string} dir - The folder a new contract is written to
 * @returns {string} Such as `https://contracts.codeforamerica.org/core/components`
 */
export function frameworkComponents(dir) {
  const framework = discover(dir).find((file) => file.type === 'package' && file.package === '@codeforamerica/blueprint-core');
  return `${load(framework).content.url}components`;
}
