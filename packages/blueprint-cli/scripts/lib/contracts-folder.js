/**
 * Where a project's contracts are: the first folder its blueprint.yaml lists
 * in sources, or the project's own folder when it lists none, as the build
 * reads it.
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import yaml from 'js-yaml';

/**
 * @param {string} root - The project's folder, with its blueprint.yaml
 * @returns {string}
 * @throws {Error} When the folder has no blueprint.yaml
 */
export function contractsFolder(root) {
  const file = join(root, 'blueprint.yaml');
  if (!existsSync(file)) throw new Error(`${root} has no blueprint.yaml. Start a project with blueprint-scaffold project, or give --out the project's folder.`);
  const sources = yaml.load(readFileSync(file, 'utf8'))?.sources;
  return join(root, sources?.[0] ?? '.');
}
