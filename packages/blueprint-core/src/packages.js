/**
 * Find the contract packages a contract set uses.
 *
 * A package holds contracts when it has a `blueprint.yaml` at its root; see
 * read-package.js.
 *
 * A contract set has the same file, so a set and a package look alike. Which
 * packages a set uses, and at which versions, is npm's: they're its
 * dependencies, pinned by its lock file, and a package's name and version come
 * from its package.json. Finding them means looking at each dependency for a
 * `blueprint.yaml`, the way Jest finds a preset by its `jest-preset.json`. A
 * package's own dependencies are followed only through packages that have the
 * file, so a contract package that builds on another brings it along, and
 * nothing else is read.
 *
 * Packages are found on disk the way Node finds them, in `node_modules` beside
 * the set and then in each folder above it, since npm workspaces install them
 * at the top. Files are read directly rather than through `require.resolve`,
 * which a package's `exports` field can refuse.
 */

import { existsSync, realpathSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { readPackage, readPackageJson } from './read-package.js';

// A set's devDependencies are installed where it's built, so they count. A
// package's aren't: npm never installs a dependency's devDependencies, so
// counting them would find them in a workspace and not in a state's project.
const PACKAGE_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const SET_FIELDS = [...PACKAGE_FIELDS, 'devDependencies'];

/**
 * Find every contract package a contract set uses.
 *
 * @param {string} setDir - Absolute path to the folder holding the set's package.json
 * A dependency that isn't installed is skipped: it can't be told to hold
 * contracts, and an install can leave packages out on purpose, as
 * `npm ci --omit=dev` does. A $ref to a missing package's URL is still
 * reported, by validation.
 *
 * @returns {{ name: string, version: string, dir: string, sources: string[], url: string }[]}
 *   One entry per installed copy, sorted by name. A set with no package.json,
 *   or none of whose dependencies has a `blueprint.yaml`, has none.
 */
export function findPackages(setDir) {
  const found = new Map();

  function visit(fromDir, fields) {
    for (const name of dependencyNames(readPackageJson(fromDir), fields)) {
      const dir = locate(name, fromDir);
      if (!dir || found.has(dir)) continue;
      const contractPackage = readPackage(dir);
      if (!contractPackage) continue;
      found.set(dir, contractPackage);
      visit(dir, PACKAGE_FIELDS);
    }
  }

  visit(setDir, SET_FIELDS);

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir));
}

function dependencyNames(manifest, fields) {
  if (!manifest) return [];
  return [...new Set(fields.flatMap((field) => Object.keys(manifest[field] ?? {})))];
}

/**
 * Where Node would find package `name` from `fromDir`, or null when it isn't
 * installed. The real path, since a workspace package is a symlink in
 * node_modules and one package mustn't count as two copies.
 */
function locate(name, fromDir) {
  let dir = resolve(fromDir);
  for (;;) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
