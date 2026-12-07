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
import { discover } from './discover.js';
import { readPackage, readPackageJson, urlIn } from './read-package.js';

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

/**
 * Find every contract package a contract set uses.
 *
 * @param {string} setDir - Absolute path to the folder holding the set's package.json
 * @returns {{ name: string, version: string, dir: string, sources: string[], url: string }[]}
 *   One entry per installed copy, sorted by name. A set with no package.json,
 *   or none of whose dependencies has a `blueprint.yaml`, has none.
 */
export function findPackages(setDir) {
  const found = new Map();

  function visit(fromDir) {
    for (const name of dependencyNames(readPackageJson(fromDir))) {
      const dir = locate(name, fromDir);
      if (!dir || found.has(dir)) continue;
      const contractPackage = readPackage(dir);
      if (!contractPackage) continue;
      found.set(dir, contractPackage);
      visit(dir);
    }
  }

  visit(setDir);

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir));
}

/**
 * Every contract file the packages hold, under the URL other packages know it
 * by: the package's prefix followed by the file's path within its source
 * folder.
 *
 * @param {{ name: string, dir: string, sources: string[], url: string }[]} packages - From findPackages
 * @returns {Map<string, { package: string, path: string }>} URL → the package
 *   and the file's absolute path
 * @throws {Error} When one package's prefix is the same as another's, or
 *   contains it, so a URL could mean a file in either; or when two files in
 *   one package come out at the same URL, from two source folders
 */
export function packageUrls(packages) {
  for (const a of packages) {
    for (const b of packages) {
      if (a !== b && b.url.startsWith(a.url) && (a.url !== b.url || a.name < b.name)) {
        throw new Error(
          a.url === b.url
            ? `${a.name} and ${b.name} both use the URL ${a.url}, so a URL under it could mean a file in either.`
            : `${b.name}'s URL ${b.url} is inside ${a.name}'s URL ${a.url}, so a URL under it could mean a file in either.`,
        );
      }
    }
  }

  const urls = new Map();
  for (const pkg of packages) {
    for (const source of pkg.sources) {
      for (const { path } of discover(source)) {
        const url = urlIn(pkg, path);
        if (!url) continue; // the package's own blueprint.yaml
        const taken = urls.get(url);
        if (taken?.path === path) continue; // one source folder inside another
        if (taken) {
          throw new Error(`${pkg.name} has two files at ${url}: ${taken.path} and ${path}. Rename one.`);
        }
        urls.set(url, { package: pkg.name, path });
      }
    }
  }
  return urls;
}

function dependencyNames(manifest) {
  if (!manifest) return [];
  return [...new Set(DEPENDENCY_FIELDS.flatMap((field) => Object.keys(manifest[field] ?? {})))];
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
