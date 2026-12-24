/**
 * Finding the contract packages a set uses: npm dependencies with a
 * `blueprint.yaml` at their root.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findPackages } from '../../src/packages.js';
import { readPackage, repositoryIn } from '../../src/read-package.js';
import { discover, packageFiles } from '../../src/discover.js';
import { load } from '../../src/load.js';

/** Where the framework's files sit in a set: discover brings them to every folder that isn't a build. */
const FRAMEWORK = 'packages/@codeforamerica/blueprint-core/';
const withoutFramework = (files) => files.filter((f) => !f.relativePath.startsWith(FRAMEWORK));
/** The contracts among what discover found, without the framework's or any package's blueprint.yaml. */
const contractsOf = (files) => withoutFramework(files).filter((f) => f.type !== 'package');

let root;

/** A package folder; `blueprint`, when given, is written as its blueprint.yaml. */
function writePackage(dir, { blueprint, ...manifest }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  if (blueprint !== undefined) {
    const lines = Object.entries(blueprint).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    writeFileSync(join(dir, 'blueprint.yaml'), lines.join('\n') + '\n');
  }
  return realpathSync(dir);
}

const blueprint = (name) => ({ sources: ['contracts'], url: `https://example.org/${name}/` });

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'packages-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('readPackage', () => {
  test('reads the name, version, source folders, URL and repository', () => {
    const dir = writePackage(join(root, 'permits'), {
      name: 'permits', version: '1.2.0', blueprint: { sources: ['contracts', 'overlays'], url: 'https://example.org/permits/' },
      repository: { type: 'git', url: 'git+https://github.com/example/permits.git', directory: 'packages/permits' },
    });
    assert.deepEqual(readPackage(dir), {
      name: 'permits', version: '1.2.0', dir, sources: [join(dir, 'contracts'), join(dir, 'overlays')], url: 'https://example.org/permits/',
      repository: { url: 'https://github.com/example/permits', directory: 'packages/permits' }, settings: {},
    });
  });

  test('a repository is written as the web address a browser opens, from each of the forms npm takes', () => {
    const at = (repository) => repositoryIn({ repository });
    const permits = { url: 'https://github.com/example/permits', directory: '' };
    assert.deepEqual(at('github:example/permits'), permits);
    assert.deepEqual(at('example/permits'), permits);
    assert.deepEqual(at('gitlab:example/permits'), { url: 'https://gitlab.com/example/permits', directory: '' });
    assert.deepEqual(at({ url: 'git@github.com:example/permits.git' }), permits);
    assert.deepEqual(at({ url: 'git://github.com/example/permits.git' }), permits);
    assert.deepEqual(at({ url: 'https://github.com/example/permits', directory: './packages/permits/' }), { ...permits, directory: 'packages/permits' });
    assert.equal(at(undefined), null);
    assert.equal(at('gist:11081aaa281'), null);
  });

  test("sources defaults to the package's own folder", () => {
    const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { url: 'https://example.org/p/' } });
    assert.deepEqual(readPackage(dir).sources, [dir]);
  });

  test('a key the schema doesn\'t know is refused, so a misspelling is caught', () => {
    const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { source: ['contracts'], url: 'https://example.org/p/' } });
    assert.throws(() => readPackage(dir), /must NOT have additional properties/);
  });

  test('a package without blueprint.yaml is not a contract package', () => {
    const dir = writePackage(join(root, 'lodash'), { name: 'lodash', version: '4.0.0' });
    assert.equal(readPackage(dir), null);
  });

  test('sources of [] is a set or package with no contracts of its own', () => {
    const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { sources: [] } });
    assert.deepEqual(readPackage(dir).sources, []);
  });

  for (const sources of ['contracts', [''], [3]]) {
    test(`sources of ${JSON.stringify(sources)} is refused`, () => {
      const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { sources, url: 'https://example.org/p/' } });
      assert.throws(() => readPackage(dir), /blueprint\.yaml doesn't match blueprint-schema\.yaml: sources/);
    });
  }

  test('a source folder outside the package is refused', () => {
    const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { sources: ['contracts', '../elsewhere'], url: 'https://example.org/p/' } });
    assert.throws(() => readPackage(dir), /sources lists \.\.\/elsewhere, which is outside the package/);
  });

  for (const url of ['example.org/p/', 'https://example.org/p', '/p/']) {
    test(`a URL of ${JSON.stringify(url)} is refused`, () => {
      const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { sources: ['contracts'], url } });
      assert.throws(() => readPackage(dir), /blueprint\.yaml doesn't match blueprint-schema\.yaml: url must match pattern/);
    });
  }

  test('a set nobody refers to may give no URL', () => {
    const dir = writePackage(join(root, 'p'), { name: 'p', blueprint: { sources: ['contracts'] } });
    assert.equal(readPackage(dir).url, null);
  });

  test("reads a set's settings, apart from where its files are", () => {
    const dir = writePackage(join(root, 'set'), {
      name: 'set', blueprint: { sources: ['contracts'], events: { source: 'https://example.org/' }, relationships: { style: 'expand' } },
    });
    assert.deepEqual(readPackage(dir).settings, { events: { source: 'https://example.org/' }, relationships: { style: 'expand' } });
  });

  test('a setting the schema does not allow is refused, naming it', () => {
    const dir = writePackage(join(root, 'set'), { name: 'set', blueprint: { relationships: { style: 'inline' } } });
    assert.throws(() => readPackage(dir), /blueprint\.yaml doesn't match blueprint-schema\.yaml: relationships\/style must be equal to one of the allowed values/);
  });
});

describe('findPackages', () => {
  test('finds dependencies that have blueprint.yaml, and only those', () => {
    const set = writePackage(join(root, 'set'), {
      name: 'set',
      dependencies: { permits: '1.0.0', lodash: '4.0.0' },
      devDependencies: { '@scope/inspections': '1.0.0' },
    });
    writePackage(join(set, 'node_modules/permits'), { name: 'permits', version: '1.0.0', blueprint: blueprint('permits') });
    writePackage(join(set, 'node_modules/lodash'), { name: 'lodash', version: '4.0.0' });
    writePackage(join(set, 'node_modules/@scope/inspections'), { name: '@scope/inspections', version: '1.0.0', blueprint: blueprint('inspections') });

    assert.deepEqual(findPackages(set).map((p) => p.name), ['@scope/inspections', 'permits']);
  });

  test("a package's devDependencies don't count, as npm doesn't install them for its users", () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { inspections: '1.0.0' } });
    writePackage(join(set, 'node_modules/inspections'), {
      name: 'inspections', blueprint: blueprint('inspections'), devDependencies: { fixtures: '1.0.0' },
    });
    // Installed beside it, as a workspace would hoist it, but not for the set.
    writePackage(join(set, 'node_modules/fixtures'), { name: 'fixtures', blueprint: blueprint('fixtures') });

    assert.deepEqual(findPackages(set).map((p) => p.name), ['inspections']);
  });

  test("follows a contract package's own dependencies, but only through contract packages", () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { inspections: '1.0.0', tool: '1.0.0' } });
    writePackage(join(set, 'node_modules/inspections'), {
      name: 'inspections', blueprint: blueprint('inspections'), peerDependencies: { permits: '1.0.0' },
    });
    writePackage(join(set, 'node_modules/permits'), { name: 'permits', blueprint: blueprint('permits') });
    // A contract package reached only through something that isn't one is not followed.
    writePackage(join(set, 'node_modules/tool'), { name: 'tool', dependencies: { hidden: '1.0.0' } });
    writePackage(join(set, 'node_modules/hidden'), { name: 'hidden', blueprint: blueprint('hidden') });

    assert.deepEqual(findPackages(set).map((p) => p.name), ['permits', 'inspections']);
  });

  test('lists each package after the packages it uses, and otherwise by name', () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { zoning: '1.0.0', inspections: '1.0.0', alerts: '1.0.0' } });
    writePackage(join(set, 'node_modules/inspections'), {
      name: 'inspections', blueprint: blueprint('inspections'), peerDependencies: { zoning: '1.0.0' },
    });
    writePackage(join(set, 'node_modules/zoning'), {
      name: 'zoning', blueprint: blueprint('zoning'), peerDependencies: { permits: '1.0.0' },
    });
    writePackage(join(set, 'node_modules/permits'), { name: 'permits', blueprint: blueprint('permits') });
    writePackage(join(set, 'node_modules/alerts'), { name: 'alerts', blueprint: blueprint('alerts') });

    assert.deepEqual(findPackages(set).map((p) => p.name), ['alerts', 'permits', 'zoning', 'inspections']);
  });

  test('looks in node_modules above the set, as npm workspaces install there', () => {
    const set = writePackage(join(root, 'repo/packages/set'), { name: 'set', dependencies: { permits: '1.0.0' } });
    writePackage(join(root, 'repo/node_modules/permits'), { name: 'permits', blueprint: blueprint('permits') });
    assert.deepEqual(findPackages(set).map((p) => p.name), ['permits']);
  });

  test('a workspace package linked from node_modules counts once, at its real path', () => {
    const real = writePackage(join(root, 'repo/packages/permits'), { name: 'permits', blueprint: blueprint('permits') });
    const set = writePackage(join(root, 'repo/packages/set'), { name: 'set', dependencies: { permits: '*', inspections: '*' } });
    writePackage(join(root, 'repo/node_modules/inspections'), {
      name: 'inspections', blueprint: blueprint('inspections'), dependencies: { permits: '*' },
    });
    mkdirSync(join(root, 'repo/node_modules'), { recursive: true });
    symlinkSync(real, join(root, 'repo/node_modules/permits'), 'dir');

    const found = findPackages(set);
    assert.deepEqual(found.map((p) => p.name), ['permits', 'inspections']);
    assert.equal(found.find((p) => p.name === 'permits').dir, real);
  });

  test('two installed copies of one package are both reported', () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { permits: '2.0.0', inspections: '1.0.0' } });
    writePackage(join(set, 'node_modules/permits'), { name: 'permits', version: '2.0.0', blueprint: blueprint('permits') });
    writePackage(join(set, 'node_modules/inspections'), {
      name: 'inspections', blueprint: blueprint('inspections'), dependencies: { permits: '1.0.0' },
    });
    writePackage(join(set, 'node_modules/inspections/node_modules/permits'), { name: 'permits', version: '1.0.0', blueprint: blueprint('permits') });

    assert.deepEqual(findPackages(set).filter((p) => p.name === 'permits').map((p) => p.version).sort(), ['1.0.0', '2.0.0']);
  });

  test('a dependency that is not installed is skipped', () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { missing: '1.0.0' } });
    assert.deepEqual(findPackages(set), []);
  });

  test('a broken blueprint.yaml is reported, naming the file', () => {
    const dir = join(root, 'p');
    mkdirSync(dir);
    writeFileSync(join(dir, 'blueprint.yaml'), 'sources: [unclosed\n');
    assert.throws(() => readPackage(dir), /blueprint\.yaml is not valid YAML/);
  });

  test('a set with no package.json has no contract packages', () => {
    mkdirSync(join(root, 'bare'));
    assert.deepEqual(findPackages(join(root, 'bare')), []);
  });

  test('dependencies that depend on each other are each found once', () => {
    const set = writePackage(join(root, 'set'), { name: 'set', dependencies: { a: '*' } });
    writePackage(join(set, 'node_modules/a'), { name: 'a', blueprint: blueprint('a'), dependencies: { b: '*' } });
    writePackage(join(set, 'node_modules/b'), { name: 'b', blueprint: blueprint('b'), dependencies: { a: '*' } });
    // Neither can come after the other; the one reached first comes last.
    assert.deepEqual(findPackages(set).map((p) => p.name), ['b', 'a']);
  });
});

describe('packageFiles', () => {
  const openapi = 'openapi: 3.1.0\ninfo: {title: T, version: 1.0.0, x-domain: permits}\npaths: {}\n';
  function file(path, content = openapi) {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  }
  /** A package as readPackage gives it, with the blueprint.yaml it was read from. */
  const pkg = (name, dir, sources, url) => {
    file(join(dir, 'blueprint.yaml'), `sources: ${JSON.stringify(sources)}\n${url ? `url: ${url}\n` : ''}`);
    return { name, dir, sources: sources.map((s) => join(dir, s)), url };
  };
  /** URL → { relativePath, path } for each file with a URL. */
  const byUrl = (set, packages) => new Map(packageFiles(set, packages).filter((f) => f.url).map((f) => [f.url, { relativePath: f.relativePath, path: f.path }]));

  test("each file's URL is the prefix and its path within its source folder", () => {
    const dir = join(root, 'permits');
    file(join(dir, 'contracts/permits-openapi.yaml'));
    file(join(dir, 'contracts/schemas/shared.yaml'), 'type: object\n');
    file(join(dir, 'overlays/permits-overlay.yaml'), 'overlay: 1.0.0\ninfo: {title: O, version: 1.0.0}\nactions: []\n');
    const urls = byUrl(null, [pkg('@x/permits', dir, ['contracts', 'overlays'], 'https://example.org/permits/')]);
    assert.deepEqual([...urls.keys()].sort(), [
      'https://example.org/permits/permits-openapi.yaml',
      'https://example.org/permits/permits-overlay.yaml',
      'https://example.org/permits/schemas/shared.yaml',
    ]);
    assert.deepEqual(urls.get('https://example.org/permits/schemas/shared.yaml'), {
      relativePath: 'packages/@x/permits/schemas/shared.yaml', path: join(dir, 'contracts/schemas/shared.yaml'),
    });
  });

  test('two files at the same URL, from two source folders, are refused, naming both', () => {
    const dir = join(root, 'permits');
    file(join(dir, 'contracts/permits-openapi.yaml'));
    file(join(dir, 'overlays/permits-openapi.yaml'));
    assert.throws(
      () => packageFiles(null, [pkg('permits', dir, ['contracts', 'overlays'], 'https://example.org/permits/')]),
      /permits has two files at https:\/\/example\.org\/permits\/permits-openapi\.yaml: .*contracts.* and .*overlays.*\. Rename one\./,
    );
  });

  test("a package whose own folder is its source counts its blueprint.yaml once, as the package, not a contract", () => {
    const dir = join(root, 'permits');
    file(join(dir, 'permits-openapi.yaml'));
    file(join(dir, 'package.json'), '{"name": "permits"}');
    const files = packageFiles(null, [pkg('permits', dir, ['.'], 'https://example.org/permits/')]);
    assert.deepEqual(files.map((f) => [f.relativePath, f.type, f.url]), [
      ['packages/permits/blueprint.yaml', 'package', null],
      ['packages/permits/permits-openapi.yaml', 'openapi', 'https://example.org/permits/permits-openapi.yaml'],
    ]);
  });

  test('two packages with the same URL are refused', () => {
    assert.throws(
      () => packageFiles(null, [pkg('a', join(root, 'a'), ['.'], 'https://example.org/x/'), pkg('b', join(root, 'b'), ['.'], 'https://example.org/x/')]),
      /a and b both use the URL https:\/\/example\.org\/x\//,
    );
  });

  test("a package whose URL is inside another's is refused", () => {
    assert.throws(
      () => packageFiles(null, [pkg('a', join(root, 'a'), ['.'], 'https://example.org/x/'), pkg('b', join(root, 'b'), ['.'], 'https://example.org/x/y/')]),
      /b's URL https:\/\/example\.org\/x\/y\/ is inside a's URL https:\/\/example\.org\/x\//,
    );
  });

  test('packages with separate URLs keep their own files', () => {
    file(join(root, 'a/a-openapi.yaml'));
    file(join(root, 'b/b-openapi.yaml'));
    const urls = byUrl(null, [pkg('a', join(root, 'a'), ['.'], 'https://example.org/a/'), pkg('b', join(root, 'b'), ['.'], 'https://example.org/b/')]);
    assert.equal(urls.get('https://example.org/a/a-openapi.yaml').relativePath, 'packages/a/a-openapi.yaml');
    assert.equal(urls.get('https://example.org/b/b-openapi.yaml').relativePath, 'packages/b/b-openapi.yaml');
  });

  test("a package's URL mustn't overlap the set's own", () => {
    assert.throws(
      () => packageFiles({ name: 'intake', url: 'https://example.org/' }, [pkg('a', join(root, 'a'), ['.'], 'https://example.org/a/')]),
      /a's URL https:\/\/example\.org\/a\/ is inside intake's URL https:\/\/example\.org\//,
    );
  });

  test('a package the set uses must give a URL, which its files are referred to by', () => {
    assert.throws(
      () => packageFiles(null, [pkg('a', join(root, 'a'), ['.'], null)]),
      /a is a contract package the set uses, and its blueprint\.yaml gives no url/,
    );
  });

  test('a package with no contracts, sources: [], needs no URL, and brings only its blueprint.yaml', () => {
    mkdirSync(join(root, 'tools'), { recursive: true });
    writeFileSync(join(root, 'tools/blueprint.yaml'), 'sources: []\n');
    const files = packageFiles(null, [pkg('@x/tools', join(root, 'tools'), [], null), pkg('b', join(root, 'b'), ['.'], 'https://example.org/b/')]);
    assert.deepEqual(files.filter((f) => f.relativePath.startsWith('packages/@x/tools/')).map((f) => [f.relativePath, f.url]), [
      ['packages/@x/tools/blueprint.yaml', null],
    ]);
  });

  test("a package the set uses can't make settings: they're the set's to choose", () => {
    const used = { ...pkg('@x/a', join(root, 'a'), ['.'], 'https://example.org/a/'), settings: { events: { source: 'https://example.org/' } } };
    assert.throws(() => packageFiles(null, [used]),
      /@x\/a is a contract package the set uses, and its blueprint\.yaml sets events\. Settings are the set's to choose for the whole system/);
  });

  test('two installed copies of one package are refused, naming both', () => {
    assert.throws(
      () => packageFiles(null, [pkg('a', join(root, 'one/a'), ['.'], 'https://example.org/a/'), pkg('a', join(root, 'two/a'), ['.'], 'https://example.org/a/')]),
      /a is installed twice, at .*one\/a and .*two\/a\. .*peerDependencies/,
    );
  });
});

describe("discover reads a package through its blueprint.yaml, and a folder as a set using no packages", () => {
  /** A contract file at `path`, inside `dir`. */
  const contract = (dir, path) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), 'openapi: 3.1.0\ninfo: {title: Permits, version: 1.0.0}\npaths: {}\n');
  };
  const urls = (path) => Object.fromEntries(contractsOf(discover(path)).map((f) => [f.relativePath, f.url]));

  test("a set whose source is its own folder doesn't count its blueprint.yaml among its contracts", () => {
    const dir = writePackage(join(root, 'set'), { name: 'set', blueprint: { relationships: { style: 'expand' } } });
    contract(dir, 'domains/permits-openapi.yaml');
    assert.deepEqual(Object.keys(urls(join(dir, 'blueprint.yaml'))), ['domains/permits-openapi.yaml']);
    const own = discover(join(dir, 'blueprint.yaml')).filter((f) => f.relativePath === 'blueprint.yaml');
    assert.deepEqual(own.map((f) => [f.type, f.url]), [['package', null]]);
  });

  test("from its blueprint.yaml, each file in its sources, at its path and URL within its source folder", () => {
    const dir = writePackage(join(root, 'permits'), { name: 'permits', blueprint: blueprint('permits') });
    contract(dir, 'contracts/permits-openapi.yaml');
    contract(dir, 'tests/fixture-openapi.yaml');
    assert.deepEqual(urls(join(dir, 'blueprint.yaml')), { 'permits-openapi.yaml': 'https://example.org/permits/permits-openapi.yaml' });
  });

  test('a workspace package reached through its link in node_modules', () => {
    const dir = writePackage(join(root, 'packages/permits'), { name: 'permits', blueprint: blueprint('permits') });
    contract(dir, 'contracts/permits-openapi.yaml');
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(dir, join(root, 'node_modules/permits'));
    assert.deepEqual(urls(join(root, 'node_modules/permits/blueprint.yaml')), { 'permits-openapi.yaml': 'https://example.org/permits/permits-openapi.yaml' });
  });

  test('a set that gives no URL has files without one', () => {
    const dir = writePackage(join(root, 'permits'), { name: 'permits', blueprint: { sources: ['contracts'] } });
    contract(dir, 'contracts/permits-openapi.yaml');
    assert.deepEqual(urls(join(dir, 'blueprint.yaml')), { 'permits-openapi.yaml': null });
  });

  test('two of its files at the same path, from two source folders, are refused, naming both', () => {
    const dir = writePackage(join(root, 'permits'), { name: 'permits', blueprint: { sources: ['contracts', 'overlays'], url: 'https://example.org/permits/' } });
    contract(dir, 'contracts/permits-openapi.yaml');
    contract(dir, 'overlays/permits-openapi.yaml');
    assert.throws(() => discover(join(dir, 'blueprint.yaml')), /permits has two files at https:\/\/example\.org\/permits\/permits-openapi\.yaml/);
  });

  test("a folder inside a package, its source folder or its root, is read as a set using no packages: no URLs", () => {
    const dir = writePackage(join(root, 'permits'), { name: 'permits', blueprint: blueprint('permits') });
    contract(dir, 'contracts/permits-openapi.yaml');
    assert.deepEqual(urls(join(dir, 'contracts')), { 'permits-openapi.yaml': null });
    assert.deepEqual(urls(dir), { 'contracts/permits-openapi.yaml': null });
  });

  test('a folder in no package has no URLs', () => {
    contract(root, 'permits-openapi.yaml');
    assert.deepEqual(urls(root), { 'permits-openapi.yaml': null });
  });
});

describe('discover brings along the contract packages a set uses', () => {
  const contract = (dir, path, title = 'T') => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), `openapi: 3.1.0\ninfo: {title: ${title}, version: 1.0.0}\npaths: {}\n`);
  };
  /** A set using @x/documents, which uses @x/addresses. */
  function intake(own = { sources: ['contracts'], url: 'https://example.org/intake/' }) {
    const set = writePackage(join(root, 'intake'), {
      name: 'intake', dependencies: { '@x/documents': '1.0.0' }, blueprint: own,
    });
    contract(set, 'contracts/domains/intake/intake-openapi.yaml');
    const documents = writePackage(join(set, 'node_modules/@x/documents'), {
      name: '@x/documents', version: '1.0.0', dependencies: { '@x/addresses': '1.0.0' }, blueprint: { sources: ['contracts'], url: 'https://example.org/documents/' },
    });
    contract(documents, 'contracts/documents-openapi.yaml');
    const addresses = writePackage(join(set, 'node_modules/@x/addresses'), {
      name: '@x/addresses', version: '1.0.0', blueprint: { url: 'https://example.org/addresses/' },
    });
    contract(addresses, 'schemas/address-openapi.yaml');
    return set;
  }
  const listing = (files) => Object.fromEntries(contractsOf(files).map((f) => [f.relativePath, f.url]));

  test("from the set's blueprint.yaml: its own files, then each package's under packages/<name>/", () => {
    const set = intake();
    assert.deepEqual(listing(discover(join(set, 'blueprint.yaml'))), {
      'domains/intake/intake-openapi.yaml': 'https://example.org/intake/domains/intake/intake-openapi.yaml',
      'packages/@x/addresses/schemas/address-openapi.yaml': 'https://example.org/addresses/schemas/address-openapi.yaml',
      'packages/@x/documents/documents-openapi.yaml': 'https://example.org/documents/documents-openapi.yaml',
    });
  });

  test('each file with the npm name of the package it comes from', () => {
    const files = withoutFramework(discover(join(intake(), 'blueprint.yaml')));
    assert.deepEqual(Object.fromEntries(contractsOf(files).map((f) => [f.relativePath, f.package])), {
      'domains/intake/intake-openapi.yaml': 'intake',
      'packages/@x/addresses/schemas/address-openapi.yaml': '@x/addresses',
      'packages/@x/documents/documents-openapi.yaml': '@x/documents',
    });
  });

  test("each file with where it is in its package's repository, its source folder included, when its package.json names one", () => {
    const set = intake();
    writePackage(join(set, 'node_modules/@x/documents'), {
      name: '@x/documents', version: '1.0.0', dependencies: { '@x/addresses': '1.0.0' },
      repository: { type: 'git', url: 'git+https://github.com/x/blueprint.git', directory: 'packages/documents' },
    });
    const files = withoutFramework(discover(join(set, 'blueprint.yaml')));
    const blueprint = 'https://github.com/x/blueprint';
    assert.deepEqual(Object.fromEntries(files.filter((f) => f.package === '@x/documents').map((f) => [f.relativePath, f.repository])), {
      'packages/@x/documents/blueprint.yaml': { url: blueprint, path: 'packages/documents/blueprint.yaml' },
      'packages/@x/documents/documents-openapi.yaml': { url: blueprint, path: 'packages/documents/contracts/documents-openapi.yaml' },
    });
    assert.equal(files.find((f) => f.relativePath === 'domains/intake/intake-openapi.yaml').repository, null);
  });

  test("with the set's blueprint.yaml and each package's, which give the build each one's URL", () => {
    const files = withoutFramework(discover(join(intake(), 'blueprint.yaml'))).map(load);
    assert.deepEqual(files.filter((f) => f.type === 'package').map((f) => [f.relativePath, f.content.url]), [
      ['blueprint.yaml', 'https://example.org/intake/'],
      ['packages/@x/addresses/blueprint.yaml', 'https://example.org/addresses/'],
      ['packages/@x/documents/blueprint.yaml', 'https://example.org/documents/'],
    ]);
  });

  test('a set that gives no URL of its own still uses packages', () => {
    const set = intake({ sources: ['contracts'] });
    assert.deepEqual(listing(discover(join(set, 'blueprint.yaml'))), {
      'domains/intake/intake-openapi.yaml': null,
      'packages/@x/addresses/schemas/address-openapi.yaml': 'https://example.org/addresses/schemas/address-openapi.yaml',
      'packages/@x/documents/documents-openapi.yaml': 'https://example.org/documents/documents-openapi.yaml',
    });
  });

  test("a type filter covers the packages' files too", () => {
    const set = intake();
    writeFileSync(join(set, 'node_modules/@x/documents/contracts/documents-rules.yaml'), 'rules: {}\n');
    assert.deepEqual(withoutFramework(discover(join(set, 'blueprint.yaml'), 'openapi')).length, 3);
  });

  test('a folder brings no packages, even its source folder', () => {
    const set = intake();
    assert.deepEqual(listing(discover(join(set, 'contracts'))), { 'domains/intake/intake-openapi.yaml': null });
  });
});

describe('the framework, and built folders', () => {
  const contract = (dir, path) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), 'openapi: 3.1.0\ninfo: {title: T, version: 1.0.0}\npaths: {}\n');
  };

  test("a folder that isn't built brings the framework's files, at the URLs contracts already use", () => {
    contract(root, 'intake-openapi.yaml');
    const files = discover(root);
    const responses = files.find((f) => f.relativePath === `${FRAMEWORK}components/responses.yaml`);
    assert.equal(responses?.url, 'https://contracts.codeforamerica.org/core/components/responses.yaml');
    assert.ok(files.some((f) => f.relativePath === 'intake-openapi.yaml'));
  });

  test("a built folder is only its own files, each given its URL from the manifest", () => {
    contract(root, 'packages/@x/documents/documents-openapi.yaml');
    contract(root, 'intake-openapi.yaml');
    mkdirSync(join(root, '.blueprint'));
    writeFileSync(join(root, '.blueprint/manifest.yaml'), [
      'packages:',
      '  - { url: "https://example.org/intake/", folder: "." }',
      '  - { name: "@x/documents", url: "https://example.org/documents/", folder: packages/@x/documents }',
      '',
    ].join('\n'));
    assert.deepEqual(Object.fromEntries(discover(root).map((f) => [f.relativePath, f.url])), {
      'intake-openapi.yaml': 'https://example.org/intake/intake-openapi.yaml',
      'packages/@x/documents/documents-openapi.yaml': 'https://example.org/documents/documents-openapi.yaml',
    });
  });

  test("a built folder's files have their package's name from the manifest, the set's own included", () => {
    contract(root, 'packages/@x/tools/tools.yaml');
    contract(root, 'intake-openapi.yaml');
    mkdirSync(join(root, '.blueprint'));
    writeFileSync(join(root, '.blueprint/manifest.yaml'), [
      'packages:',
      '  - { name: "@x/set", folder: "." }',
      '  - { name: "@x/tools", folder: packages/@x/tools }',
      '',
    ].join('\n'));
    assert.deepEqual(Object.fromEntries(discover(root).map((f) => [f.relativePath, [f.package, f.url]])), {
      'intake-openapi.yaml': ['@x/set', null],
      'packages/@x/tools/tools.yaml': ['@x/tools', null],
    });
  });

  test("a built folder leaves out the folders its manifest names that hold no contracts, YAML included", () => {
    contract(root, 'intake-openapi.yaml');
    contract(root, 'dist/@x/tools/report.yaml');
    contract(root, 'config/routing.yaml');
    mkdirSync(join(root, '.blueprint'));
    writeFileSync(join(root, '.blueprint/manifest.yaml'), 'dist: dist\nconfig: config\npackages:\n  - { name: "@x/set", folder: "." }\n');
    assert.deepEqual(discover(root).map((f) => f.relativePath), ['intake-openapi.yaml']);
  });

  test("a folder holding the framework's files without a manifest is refused, as a build that lost it", () => {
    contract(root, `${FRAMEWORK}components/responses.yaml`);
    assert.throws(() => discover(root), /holds the framework's files, as a build does, but has no \.blueprint\/manifest\.yaml/);
  });

  test('so is one from before the framework was a package, with it under base/', () => {
    contract(root, 'base/components/responses.yaml');
    assert.throws(() => discover(root), /has no \.blueprint\/manifest\.yaml/);
  });
});

describe("the framework's own package", () => {
  const coreDir = realpathSync(join(import.meta.dirname, '../..'));

  test('blueprint-core reads as a contract package for its base contracts', () => {
    const core = readPackage(coreDir);
    assert.equal(core.name, '@codeforamerica/blueprint-core');
    assert.deepEqual(core.sources, [join(coreDir, 'base-contracts')]);
    assert.equal(core.url, 'https://contracts.codeforamerica.org/core/');
  });

  test('every base contract has a URL of its own, at the path contracts already use', () => {
    const urls = new Map(discover(join(coreDir, 'base-contracts')).map((f) => [f.url, f.path]));
    assert.equal(
      urls.get('https://contracts.codeforamerica.org/core/components/responses.yaml'),
      join(coreDir, 'base-contracts/components/responses.yaml'),
    );
    assert.ok(urls.has('https://contracts.codeforamerica.org/core/domains/platform/platform-events-openapi.yaml'));
  });
});
