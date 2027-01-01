/**
 * Find contract files on disk.
 *
 * The only function in the package that takes a directory. Everything
 * downstream operates on the documents the caller loads from these paths.
 */

import { readdirSync, existsSync, realpathSync } from 'fs';
import { basename, dirname, join, relative } from 'path';
import { detectType, extendedType, EXTENDABLE, isDeprecated, extractDomain } from './contract-types.js';
import { readYaml } from './load.js';
import { MANIFEST_PATH, packageFolder, urlFrom, packageFrom, repositoryFrom, addressOf, inRepository } from './manifest.js';
import { findPackages } from './packages.js';
import { baseContractsDir } from './paths.js';
import { PACKAGE_FILE, framework, readPackage, urlIn } from './read-package.js';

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
 * `url` is what other contracts call the file in a $ref: the URL prefix in a
 * package's `blueprint.yaml`, followed by the file's path within the source
 * folder holding it. Null for a file in no package, or in a set whose
 * `blueprint.yaml` gives no prefix.
 *
 * `repository` is where the file is in its package's repository: the address
 * its package.json's `repository` gives, and the file's path there, the
 * package's `directory` followed by its path in the package. Null for a file
 * in no package, or one whose package.json names no repository.
 *
 * What `path` names decides what's read:
 *
 * - A `blueprint.yaml`: a contract package, or a set that uses packages. Its
 *   files are those in the folders its `sources` lists, each at its path
 *   within its source folder, followed by the framework's files and the files
 *   of the contract packages it uses (packages.js), each at
 *   `packages/<package name>/` and its path within its source folder, such as
 *   `packages/@x/permits/schemas/fees.yaml`.
 * - A built folder, one with a manifest (`.blueprint/manifest.yaml`,
 *   manifest.js): only its own files, each given back its URL from the
 *   manifest, leaving out the folders the manifest names that hold no
 *   contracts: what generators made for people (`dist`), and a release's
 *   config (`config`).
 * - Any other folder: a contract set as someone wrote it, using no packages.
 *   Its files come with the framework's, from the blueprint-core that's
 *   running, and have no URL, even when the folder is inside a package: a
 *   package is read through its `blueprint.yaml`. A $ref to a package's URL
 *   from such a set is reported by validation. The framework's own folder
 *   doesn't bring the framework along again.
 *
 * @param {string} path - Absolute path to a folder, or to a `blueprint.yaml`
 * @param {string} [type] - Optional contract type to filter by (e.g. 'rules')
 * @returns {{ path: string, relativePath: string, url: string|null, package: string|null, repository: { url: string, path: string }|null, type: string, domain: string|null }[]}
 *   Always this shape, filtered or not
 * @throws {Error} When a folder looks built, holding the framework's files,
 *   but has no manifest; or when the set's packages can't be told apart: two installed
 *   copies of one package, two packages whose URL prefixes are the same or one
 *   inside another, or two files in a package at the same path
 */
export function discover(path, type) {
  if (!existsSync(path)) return [];
  const core = framework();

  if (basename(path) === PACKAGE_FILE) {
    const pkg = readPackage(realpathSync(dirname(path)));
    const used = findPackages(pkg.dir).filter((other) => other.dir !== core.dir);
    const own = sourceFiles(pkg).map((file) => ({ ...file, url: addressOf(pkg.url ? pkg.url + file.relativePath : null, file.content), package: pkg.name ?? null, repository: inItsRepository(pkg, file.path) }));
    return describe([packageFile(pkg, PACKAGE_FILE), ...own, ...packageFiles(pkg, pkg.dir === core.dir ? used : [core, ...used])], type);
  }

  const dir = path;
  const manifestPath = join(dir, MANIFEST_PATH);
  if (existsSync(manifestPath)) {
    const manifest = readYaml(manifestPath);
    // What generators made for people (manifest.js, distFolder), and a
    // release's config, such as its routing, are no contracts.
    const apart = [manifest?.dist, manifest?.config].filter(Boolean);
    const notContracts = (file) => !apart.some((folder) => file.relativePath.startsWith(`${folder}/`));
    return describe(walk(dir).filter(notContracts).map((file) => ({ ...file, url: urlFrom(manifest, file), package: packageFrom(manifest, file), repository: repositoryFrom(manifest, file) })), type);
  }

  // The framework's own folder, whose files keep their URLs. Matched by real
  // path, as the package's folder is.
  const realDir = realpathSync(dir);
  if (core.sources.some((source) => realDir === source || realDir.startsWith(`${source}/`))) {
    const own = walk(dir).map((file) => ({ ...file, url: addressOf(urlIn(core, join(realDir, file.relativePath)), file.content), package: core.name ?? null, repository: inItsRepository(core, join(realDir, file.relativePath)) }));
    return describe([packageFile(core, PACKAGE_FILE), ...own], type);
  }
  if (existsSync(join(dir, packageFolder(core.name))) || existsSync(join(dir, 'base/components/responses.yaml'))) {
    throw new Error(
      `${dir} holds the framework's files, as a build does, but has no ${MANIFEST_PATH}. ` +
        'Build it again, or copy the build with its .blueprint folder.',
    );
  }

  const own = walk(dir).map((file) => ({ ...file, url: null, package: null, repository: null }));
  return describe([...own, ...packageFiles(null, [core])], type);
}

/** The shape discover returns, filtered by type when one is given. */
function describe(files, type) {
  const complete = extendedTypes(files).map(({ content, ...file }) => ({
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
 * @throws {Error} When two copies of one package are installed; when a
 *   package gives no URL prefix; when one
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
    if (!a.url && a.sources.length > 0) {
      throw new Error(
        `${a.name} is a contract package the set uses, and its blueprint.yaml gives no url. Its files are ` +
          'referred to by that URL prefix; add one, or, for a package with no contracts, sources: [].',
      );
    }
    const settings = Object.keys(a.settings ?? {});
    if (settings.length) {
      throw new Error(
        `${a.name} is a contract package the set uses, and its blueprint.yaml sets ${settings.join(', ')}. ` +
          "Settings are the set's to choose for the whole system, so only the set's own blueprint.yaml makes them; " +
          'remove them from the package.',
      );
    }
  }

  const all = [set, ...packages].filter((pkg) => pkg?.url);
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

  return packages.flatMap((pkg) => [
    packageFile(pkg, `${packageFolder(pkg.name)}/${PACKAGE_FILE}`),
    ...sourceFiles(pkg).map((file) => ({
      ...file,
      relativePath: `${packageFolder(pkg.name)}/${file.relativePath}`,
      url: addressOf(pkg.url + file.relativePath, file.content),
      package: pkg.name ?? null,
      repository: inItsRepository(pkg, file.path),
    })),
  ]);
}

/**
 * A package's `blueprint.yaml`, as a document of type `package`: it gives the
 * build each package's URL prefix, from the one place the package states it
 * (manifest.js, manifestOf). It describes the package, so it has no URL of
 * its own.
 *
 * @param {{ dir: string }} pkg - From readPackage
 * @param {string} relativePath - Where it sits in the set
 */
function packageFile(pkg, relativePath) {
  const path = join(pkg.dir, PACKAGE_FILE);
  return { path, relativePath, url: null, package: pkg.name ?? null, repository: inItsRepository(pkg, path), type: 'package', content: readYaml(path) };
}

/**
 * Where a package's file is in the package's repository: the folder its
 * package.json names (read-package.js, repositoryIn), then the file's path in
 * the package, its source folder included. Null when its package.json names
 * no repository.
 *
 * @param {{ dir: string, repository: { url: string, directory: string }|null }} pkg - From readPackage
 * @param {string} path - The file's absolute path
 * @returns {{ url: string, path: string }|null}
 */
function inItsRepository(pkg, path) {
  if (!pkg.repository) return null;
  return { url: pkg.repository.url, path: inRepository(pkg.repository.directory, relative(pkg.dir, path).replace(/\\/g, '/')) };
}

/**
 * A package's files, from each of its source folders, each with its path
 * within the folder holding it.
 *
 * @throws {Error} When two files come out at the same path, from two source
 *   folders, so they'd have the same URL
 */
function sourceFiles(pkg) {
  const files = [];
  const taken = new Map();
  // A source can be the package's own folder, which holds its blueprint.yaml:
  // that describes the package, and is no contract of it.
  const own = join(pkg.dir, PACKAGE_FILE);
  for (const source of pkg.sources) {
    for (const file of walk(source)) {
      if (file.path === own) continue;
      const other = taken.get(file.relativePath);
      if (other === file.path) continue; // one source folder inside another
      if (other) {
        const at = pkg.url ? pkg.url + file.relativePath : file.relativePath;
        throw new Error(`${pkg.name ?? pkg.dir} has two files at ${at}: ${other} and ${file.path}. Rename one.`);
      }
      taken.set(file.relativePath, file.path);
      files.push(file);
    }
  }
  return files;
}

/**
 * A custom contract whose schema extends the framework's registry or config
 * schema takes that type: a package's schema for a kind of registry, with
 * `allOf: [{ $ref: .../core/schemas/registry-schema.yaml }]`, makes its
 * contracts registries, which the framework serves and checks as it does any.
 * The schema is found by its URL among the files (contract-types.js,
 * extendedType). One extending another of the framework's schemas is refused
 * by validation (extends-unsupported), and its contracts stay custom.
 *
 * @param {{ type: string, url: string|null, content: * }[]} files
 */
function extendedTypes(files) {
  const frameworkUrl = framework().url;
  // By URL, and by the $id a schema declares, as validation finds a schema: a
  // set given as a folder gives its own files no URL.
  const byUrl = new Map([
    ...files.filter((file) => typeof file.content?.$id === 'string').map((file) => [file.content.$id, file]),
    ...files.filter((file) => file.url).map((file) => [file.url, file]),
  ]);
  const byPath = new Map(files.map((file) => [file.relativePath, file]));
  // A ref the build wrote as a path to a file, relative to the schema's own.
  const urlOf = (ref, fromUrl) => {
    if (/^https?:\/\//.test(ref)) return ref;
    const from = byUrl.get(fromUrl)?.relativePath;
    const at = from && byPath.get(joinPath(from, ref));
    return at?.url ?? new URL(ref, fromUrl).href;
  };
  return files.map((file) => {
    const named = file.content?.$schema;
    if (file.type !== 'custom' || typeof named !== 'string') return file;
    const type = extendedType(named, (url) => byUrl.get(url)?.content, frameworkUrl, urlOf);
    return EXTENDABLE.has(type) ? { ...file, type } : file;
  });
}

/** A relative path from a file's own, as a path within the set: `a/b/c.yaml` and `../d.yaml` give `a/d.yaml`. */
function joinPath(from, ref) {
  const parts = from.split('/').slice(0, -1);
  for (const part of ref.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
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
        type: detectType(entry.name, content, framework().url),
        content,
      });
    }
  }

  visit(dir);
  return found;
}
