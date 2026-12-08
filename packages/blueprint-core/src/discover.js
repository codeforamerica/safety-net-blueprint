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
import { MANIFEST_PATH, packageFolder, urlFrom } from './manifest.js';
import { findPackages } from './packages.js';
import { baseContractsDir } from './paths.js';
import { PACKAGE_FILE, packageOf, urlIn } from './read-package.js';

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
 * A folder is either built or not. A build has a manifest
 * (`.blueprint/manifest.yaml`, manifest.js), and is only its own files, each
 * given back its URL from the manifest. A folder without one is contracts as
 * someone wrote them, which point at the framework and at the packages they
 * use, so those come along: the framework's files, from the blueprint-core
 * that's running, and, when `dir` is one of its package's source folders, the
 * files of the contract packages the set uses (packages.js). Each sits at
 * `packages/<package name>/` followed by its path within its source folder,
 * such as `packages/@x/permits/schemas/fees.yaml`. The framework's own folder
 * doesn't bring the framework along again.
 *
 * @param {string} dir - Absolute path to the directory to walk
 * @param {string} [type] - Optional contract type to filter by (e.g. 'rules')
 * @returns {{ path: string, relativePath: string, url: string|null, type: string, domain: string|null }[]}
 *   Always this shape, filtered or not
 * @throws {Error} When a folder looks built, holding the framework's files,
 *   but has no manifest; or when the set's packages can't be told apart: two installed
 *   copies of one package, two packages whose URL prefixes are the same or one
 *   inside another, or two files in a package at the same URL
 */
export function discover(dir, type) {
  if (!existsSync(dir)) return [];

  const manifestPath = join(dir, MANIFEST_PATH);
  if (existsSync(manifestPath)) {
    const manifest = readYaml(manifestPath);
    return describe(walk(dir).map((file) => ({ ...file, url: urlFrom(manifest, file.relativePath) })), type);
  }

  // Files are matched to the package's sources by real path, as the package's
  // folder is.
  const realDir = realpathSync(dir);
  const pkg = packageOf(realDir);
  const own = walk(dir).map((file) => ({ ...file, url: pkg ? urlIn(pkg, join(realDir, file.relativePath)) : null }));

  const core = framework();
  if (core.sources.some((source) => realDir === source || realDir.startsWith(`${source}/`))) return describe(own, type);
  if (existsSync(join(dir, packageFolder(core.name))) || existsSync(join(dir, 'base/components/responses.yaml'))) {
    throw new Error(
      `${dir} holds the framework's files, as a build does, but has no ${MANIFEST_PATH}. ` +
        'Build it again, or copy the build with its .blueprint folder.',
    );
  }

  const isSet = pkg?.sources.includes(realDir);
  const used = (isSet ? findPackages(pkg.dir) : []).filter((other) => other.dir !== core.dir);
  return describe([...own, ...packageFiles(isSet ? pkg : null, [core, ...used])], type);
}

/** blueprint-core's own package: the framework's contracts, read once. */
let frameworkPackage;
export function framework() {
  frameworkPackage ??= packageOf(realpathSync(baseContractsDir));
  return frameworkPackage;
}

/** The shape discover returns, filtered by type when one is given. */
function describe(files, type) {
  const complete = files.map(({ content, ...file }) => ({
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
        files.push({ ...file, relativePath: `${packageFolder(pkg.name)}/${file.relativePath}`, url });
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
