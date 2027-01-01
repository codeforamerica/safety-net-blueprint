/**
 * The URL prefix the framework's blueprint.yaml gives its files, under which
 * are its shared components and defs. `discover` brings the framework's files,
 * its blueprint.yaml among them, from any folder.
 */

import { discover, load } from '@codeforamerica/blueprint-core';

/**
 * @param {string} dir - The folder a new contract is written to
 * @returns {string} Such as `https://contracts.codeforamerica.org/core/`
 */
export function frameworkUrl(dir) {
  const framework = discover(dir).find((file) => file.type === 'package' && file.package === '@codeforamerica/blueprint-core');
  return load(framework).content.url;
}
