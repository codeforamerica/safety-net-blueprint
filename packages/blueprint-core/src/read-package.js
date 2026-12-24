/**
 * Read a contract package's `blueprint.yaml`, and find the package a folder
 * belongs to.
 *
 * A package holds contracts when it has a `blueprint.yaml` at its root, naming
 * the folders its contracts are in and the URL prefix its files are known by:
 *
 *   sources: [contracts]
 *   url: https://example.org/permits/
 *
 * `sources` follows Smithy's: a list of folders, relative to the package. It
 * defaults to the package's own folder. A package's name and version come from
 * its package.json. A set's `blueprint.yaml` also holds its settings
 * (build/settings.js).
 */

import { existsSync, readFileSync, realpathSync } from 'fs';
import { dirname, isAbsolute, join, relative, resolve } from 'path';
import Ajv2020 from 'ajv/dist/2020.js';
import { readYaml } from './load.js';
import { schemasDir, baseContractsDir } from './paths.js';
import { SETTING_NAMES, settingsOf, refuseNotYet } from './build/settings.js';
import { PACKAGE_FILE } from './manifest.js';

export { PACKAGE_FILE };

/**
 * Read a package's `blueprint.yaml`.
 *
 * @param {string} packageDir - Absolute path to the package's folder
 * @returns {{ name: string, version: string, dir: string, sources: string[], url: string|null, repository: { url: string, directory: string }|null, settings: object }|null}
 *   The package, with `sources` as absolute paths, or null when it has no
 *   `blueprint.yaml`. `url` is null for a set that gives its files none;
 *   `repository` is from its package.json (repositoryIn); `settings` holds
 *   only the settings it makes.
 * @throws {Error} When the file doesn't match `schemas/blueprint-schema.yaml`,
 *   or lists a source folder outside the package
 */
export function readPackage(packageDir) {
  const path = join(packageDir, PACKAGE_FILE);
  if (!existsSync(path)) return null;

  const config = readYaml(path) ?? {};
  const packageJson = readPackageJson(packageDir) ?? {};
  const { name, version } = packageJson;

  const check = schemaCheck();
  if (!check(config)) {
    const problems = check.errors.map((e) => `${e.instancePath.slice(1) || '(top level)'} ${e.message}`);
    throw new Error(`${path} doesn't match blueprint-schema.yaml: ${problems.join('; ')}.`);
  }

  // What the schema can't say: each folder must be inside the package.
  const sources = (config.sources ?? ['.']).map((folder) => {
    const absolute = resolve(packageDir, folder);
    const inside = relative(packageDir, absolute);
    if (inside.startsWith('..') || isAbsolute(inside)) {
      throw new Error(`${path}: sources lists ${folder}, which is outside the package.`);
    }
    return absolute;
  });

  return { name, version, dir: packageDir, sources, url: config.url ?? null, repository: repositoryIn(packageJson), settings: settingsOf(config) };
}

/** npm's shorthands for a repository, `github:owner/name` and the like, and the site each names. */
const SHORTHAND_HOSTS = { github: 'github.com', gitlab: 'gitlab.com', bitbucket: 'bitbucket.org' };

/**
 * Where a package's code is, from its package.json's `repository`, as npm
 * defines it: the repository's web address, and the folder in it that holds
 * the package, `directory`, which a monorepo gives. The address is the one a
 * browser opens: `git+` and `.git` dropped, an SSH or `git://` address
 * written as `https://`, and npm's shorthands, `github:owner/name`,
 * `gitlab:`, `bitbucket:` and a bare `owner/name`, written out.
 *
 * @param {object} packageJson
 * @returns {{ url: string, directory: string }|null} `directory` is '' for a
 *   package at the repository's root; null when it names no repository, or
 *   one that isn't a web address, such as a gist
 */
export function repositoryIn(packageJson) {
  const field = packageJson?.repository;
  const written = typeof field === 'string' ? field : field?.url;
  if (typeof written !== 'string') return null;
  const shorthand = written.match(/^(?:(github|gitlab|bitbucket):)?([\w.-]+\/[\w.-]+)$/);
  const url = shorthand
    ? `https://${SHORTHAND_HOSTS[shorthand[1] ?? 'github']}/${shorthand[2]}`
    : written
      .replace(/^git\+/, '')
      .replace(/^git@([^:]+):/, 'https://$1/')
      .replace(/^(git|ssh):\/\/(git@)?/, 'https://')
      .replace(/\.git$/, '')
      .replace(/\/$/, '');
  if (!/^https?:\/\//.test(url)) return null;
  const directory = typeof field === 'object' && typeof field.directory === 'string' ? field.directory.replace(/^\.?\/|\/$/g, '') : '';
  return { url, directory };
}

/**
 * Check a set's settings, as `build` is given them: what
 * `schemas/blueprint-schema.yaml` allows for each, and implemented.
 *
 * @param {object} settings
 * @throws {Error} Naming each problem
 */
export function checkSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('build: settings must be an object, as a blueprint.yaml writes them.');
  }
  const others = Object.keys(settings).filter((name) => !SETTING_NAMES.includes(name));
  if (others.length) {
    throw new Error(`build: ${others.join(', ')} ${others.length === 1 ? 'is no setting' : 'are no settings'}. Settings are ${SETTING_NAMES.join(', ')}.`);
  }
  const check = schemaCheck();
  if (!check(settings)) {
    const problems = check.errors.map((e) => `${e.instancePath.slice(1) || '(top level)'} ${e.message}`);
    throw new Error(`build: settings don't match blueprint-schema.yaml: ${problems.join('; ')}.`);
  }
  refuseNotYet(settings);
}

/**
 * The contract package a folder belongs to.
 *
 * A folder's package is the nearest folder at or above it with a
 * package.json, the rule Node uses for a file's package scope. Only that
 * folder's `blueprint.yaml` counts: looking further up would give an
 * installed package without one the URLs of the project it's installed in.
 * The real path is used, so a workspace package reached through a symlink in
 * node_modules is the same package as the folder itself.
 *
 * @param {string} dir - A folder that exists
 * @returns {ReturnType<typeof readPackage>} The package, or null when the
 *   folder's package has no `blueprint.yaml`, or it has no package
 */
export function packageOf(dir) {
  let current = realpathSync(dir);
  for (;;) {
    if (existsSync(join(current, 'package.json'))) return readPackage(current);
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * The URL a package gives a file: its prefix followed by the file's path
 * within the source folder holding it.
 *
 * @param {{ dir: string, sources: string[], url: string }} pkg - From readPackage
 * @param {string} path - The file's absolute real path
 * @returns {string|null} Null when the file is in none of the package's
 *   sources, or is the package's own `blueprint.yaml`
 */
export function urlIn(pkg, path) {
  if (path === join(pkg.dir, PACKAGE_FILE)) return null;
  for (const source of pkg.sources) {
    const inside = relative(source, path);
    if (inside && !inside.startsWith('..') && !isAbsolute(inside)) {
      return pkg.url + inside.replace(/\\/g, '/');
    }
  }
  return null;
}

/**
 * A folder's package.json, or null when it has none.
 *
 * @param {string} dir
 * @returns {object|null}
 * @throws {Error} When the file isn't valid JSON
 */
export function readPackageJson(dir) {
  const path = join(dir, 'package.json');
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`${path} is not valid JSON: ${err.message}`);
  }
}

let compiled;
function schemaCheck() {
  compiled ??= new Ajv2020({ allErrors: true }).compile(readYaml(join(schemasDir, 'blueprint-schema.yaml')));
  return compiled;
}

/** blueprint-core's own package: the framework's contracts, read once. */
let frameworkPackage;
export function framework() {
  frameworkPackage ??= packageOf(realpathSync(baseContractsDir));
  return frameworkPackage;
}
