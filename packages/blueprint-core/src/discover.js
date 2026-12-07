/**
 * Find contract files on disk.
 *
 * The only function in the package that takes a directory. Everything
 * downstream operates on the documents the caller loads from these paths.
 */

import { readdirSync, existsSync, realpathSync } from 'fs';
import { join, relative } from 'path';
import { detectType, isDeprecated, extractDomain } from './contract-types.js';
import { readYaml } from './load.js';
import { findPackages } from './packages.js';
import { PACKAGE_FILE, packageOf, urlIn } from './read-package.js';

/** Where a contract package's files sit in the set, under their package's name. */
const PACKAGES_FOLDER = 'packages';

/**
 * Walk a directory tree for contract files, reporting each file's type.
 *
 * `relativePath` is the file's position within the contract set, and is part
 * of a document's identity there — generated overlays address their targets by
 * relative path, so a document that does not know where it sits cannot be
 * projected into its sibling spec.
 *
 * Dot-prefixed directories and node_modules are skipped. A file that does not
 * parse throws, naming the file. Skipping it instead left the set without it:
 * validate never saw the file, so nothing reported it, and a state machine
 * with a typo simply was not there.
 *
 * Deprecated documents are skipped too. They stay in the tree for reference
 * but are not resolved, validated or served, and every caller was filtering
 * them out immediately after discovering them.
 *
 * `domain` is what the file declares, and null where it declares none.
 *
 * `url` is what other contracts call the file in a $ref: the URL prefix in the
 * `blueprint.yaml` of the package `dir` is in, followed by the file's path
 * within the package's source folder holding it (read-package.js). Null when
 * that package has no `blueprint.yaml`, or the file is in none of its sources.
 * A package's own `blueprint.yaml` isn't a contract, and is skipped.
 *
 * When `dir` is one of its package's source folders, it holds a contract set's
 * own contracts, and the files of the contract packages the set uses come
 * along (packages.js): each at `packages/<package name>/` followed by its path
 * within its source folder, such as `packages/@x/permits/schemas/fees.yaml`.
 * Any other folder, such as a build's output, is only its own files.
 *
 * @param {string} dir - Absolute path to the directory to walk
 * @param {string} [type] - Optional contract type to filter by (e.g. 'rules')
 * @returns {{ path: string, relativePath: string, url: string|null, type: string, domain: string|null }[]}
 *   Always this shape, filtered or not
 * @throws {Error} When the set's packages can't be told apart: two installed
 *   copies of one package, two packages whose URL prefixes are the same or one
 *   inside another, or two files in a package at the same URL
 */
export function discover(dir, type) {
  if (!existsSync(dir)) return [];

  // Files are matched to the package's sources by real path, as the package's
  // folder is.
  const realDir = realpathSync(dir);
  const pkg = packageOf(realDir);
  const own = walk(dir).map((file) => ({ ...file, url: pkg ? urlIn(pkg, join(realDir, file.relativePath)) : null }));
  const used = pkg?.sources.includes(realDir) ? packageFiles(pkg, findPackages(pkg.dir)) : [];

  const complete = [...own, ...used].map(({ content, ...file }) => ({
    ...file,
    domain: extractDomain(content),
  }));

  return type ? complete.filter((f) => f.type === type) : complete;
}

/**
 * The files of the contract packages a set uses, each at
 * `packages/<package name>/` and the URL its package gives it.
 *
 * Exported for tests; not part of the package's API.
 *
 * @param {{ name: string, url: string }|null} set - The set's own package, whose
 *   URL prefix mustn't overlap theirs either
 * @param {{ name: string, dir: string, sources: string[], url: string }[]} packages - From findPackages
 * @returns {{ path: string, relativePath: string, type: string, content: *, url: string }[]}
 * @throws {Error} When two copies of one package are installed; when one
 *   package's prefix is the same as another's, or contains it, so a URL could
 *   mean a file in either; or when two files in one package come out at the
 *   same URL, from two source folders
 */
export function packageFiles(set, packages) {
  for (const a of packages) {
    const b = packages.find((other) => other !== a && other.name === a.name);
    if (b) {
      throw new Error(
        `${a.name} is installed twice, at ${a.dir} and ${b.dir}. A contract package should list the contract ` +
          'packages it uses as peerDependencies, so that the set installs one copy.',
      );
    }
  }

  const all = set ? [set, ...packages] : packages;
  for (const a of all) {
    for (const b of all) {
      if (a !== b && b.url.startsWith(a.url) && (a.url !== b.url || a.name < b.name)) {
        throw new Error(
          a.url === b.url
            ? `${a.name} and ${b.name} both use the URL ${a.url}, so a URL under it could mean a file in either.`
            : `${b.name}'s URL ${b.url} is inside ${a.name}'s URL ${a.url}, so a URL under it could mean a file in either.`,
        );
      }
    }
  }

  const files = [];
  const taken = new Map();
  for (const pkg of packages) {
    for (const source of pkg.sources) {
      for (const file of walk(source)) {
        const url = pkg.url + file.relativePath;
        const other = taken.get(url);
        if (other === file.path) continue; // one source folder inside another
        if (other) {
          throw new Error(`${pkg.name} has two files at ${url}: ${other} and ${file.path}. Rename one.`);
        }
        taken.set(url, file.path);
        files.push({ ...file, relativePath: `${PACKAGES_FOLDER}/${pkg.name}/${file.relativePath}`, url });
      }
    }
  }
  return files;
}

/**
 * Every contract file under `dir`, parsed, with its path relative to `dir`.
 *
 * @param {string} dir
 * @returns {{ path: string, relativePath: string, type: string, content: * }[]}
 */
function walk(dir) {
  const found = [];

  function visit(currentDir) {
    let entries;
    try {
      entries = readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.name === 'node_modules') continue;

      const absPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        visit(absPath);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith('.yaml')) continue;
      // A package's own blueprint.yaml, beside its package.json.
      if (entry.name === PACKAGE_FILE && existsSync(join(currentDir, 'package.json'))) continue;

      const content = readYaml(absPath);
      if (isDeprecated(content)) continue;

      found.push({
        path: absPath,
        relativePath: relative(dir, absPath).replace(/\\/g, '/'),
        type: detectType(entry.name, content),
        content,
      });
    }
  }

  visit(dir);
  return found;
}
