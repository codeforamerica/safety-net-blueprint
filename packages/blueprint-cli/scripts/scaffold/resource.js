/**
 * blueprint-scaffold resource: add a resource to a domain's API, its create,
 * read, update, delete and list requests, schemas and one example, as
 * blueprint-scaffold domain writes a domain's first. The API's file keeps its
 * comments and formatting: only the new resource is added to it.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';
import { frameworkComponents } from '../lib/framework.js';
import { contractsFolder } from '../lib/contracts-folder.js';
import { toKebabCase, toPascalCase } from '../lib/names.js';
import { apiSpec } from './domain.js';

/**
 * The prefix the API's paths share, such as `/workflow` for `/workflow/tasks`,
 * so a new resource's paths share it too. None when its paths have none.
 *
 * @param {object} paths - The API's paths
 * @returns {string}
 */
export function pathPrefix(paths = {}) {
  const keys = Object.keys(paths);
  if (keys.length === 0) return '';
  const shortest = keys.reduce((a, b) => (a.split('/').length <= b.split('/').length ? a : b));
  const segments = shortest.split('/').filter(Boolean);
  return segments.length > 1 ? `/${segments.slice(0, -1).join('/')}` : '';
}

/**
 * Add a resource to an API document, as `yaml` parses it, so what's already
 * there stays as it was written.
 *
 * @param {import('yaml').Document} document - The domain's API
 * @param {string} domain
 * @param {string} resource - In PascalCase
 * @param {string} componentsPrefix - Where the framework's shared parameters and responses are
 * @throws {Error} When the API already has a schema by the resource's name
 */
export function addResource(document, domain, resource, componentsPrefix) {
  if (document.hasIn(['components', 'schemas', resource])) {
    throw new Error(`The API already has a schema named ${resource}.`);
  }
  const added = YAML.parse(apiSpec(domain, resource, componentsPrefix));
  const prefix = pathPrefix(document.get('paths')?.toJSON());
  if (!document.has('tags')) document.set('tags', document.createNode([]));
  document.get('tags').add(document.createNode(added.tags[0]));
  for (const [path, item] of Object.entries(added.paths)) document.setIn(['paths', prefix + path], document.createNode(item));
  for (const section of ['parameters', 'schemas', 'examples']) {
    for (const [name, value] of Object.entries(added.components[section] ?? {})) {
      document.setIn(['components', section, name], document.createNode(value));
    }
  }
}

/**
 * Add a resource to a domain in a project.
 *
 * @param {{ root: string, domain: string, resource: string }} options - The project's folder, the domain's name and the resource's
 * @returns {string[]} The file it changed
 * @throws {Error} When the domain has no API yet, or already has the resource
 */
export function scaffoldResource({ root, domain, resource }) {
  const name = toKebabCase(domain);
  const path = join(contractsFolder(root), `${name}-openapi.yaml`);
  if (!existsSync(path)) throw new Error(`${path} isn't there. Start the domain with blueprint-scaffold domain ${name} --resource ${toPascalCase(resource)}.`);
  const document = YAML.parseDocument(readFileSync(path, 'utf8'));
  addResource(document, name, toPascalCase(resource), frameworkComponents(root));
  writeFileSync(path, document.toString());
  return [path];
}
