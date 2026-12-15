/**
 * A build's manifest: which folder holds each package's files, and their URL
 * prefix. A build writes it beside its files and an artifact carries it, and
 * both give the built files back their URLs from it.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { manifestOf, urlFrom } from '../../src/manifest.js';
import { generate, extract } from '../../src/index.js';
import { toDoc } from '../../src/doc.js';

/** A package's blueprint.yaml, as discover returns it. */
const pkg = (relativePath, url) => ({ relativePath, type: 'package', url: null, content: { sources: ['contracts'], ...(url ? { url } : {}) } });

const packages = [
  pkg('blueprint.yaml', 'https://example.org/intake/'),
  pkg('packages/@x/documents/blueprint.yaml', 'https://example.org/documents/'),
  pkg('packages/addresses/blueprint.yaml', 'https://example.org/addresses/'),
];

const docs = [
  { relativePath: 'domains/intake/intake-openapi.yaml', url: 'https://example.org/intake/domains/intake/intake-openapi.yaml' },
  { relativePath: 'packages/@x/documents/schemas/document.yaml', url: 'https://example.org/documents/schemas/document.yaml' },
  { relativePath: 'packages/addresses/address.yaml', url: 'https://example.org/addresses/address.yaml' },
];

describe('manifestOf', () => {
  test("one entry per package, from its blueprint.yaml, the set's own at .", () => {
    assert.deepEqual(manifestOf([...packages, ...docs]), {
      packages: [
        { url: 'https://example.org/intake/', folder: '.' },
        { name: '@x/documents', url: 'https://example.org/documents/', folder: 'packages/@x/documents' },
        { name: 'addresses', url: 'https://example.org/addresses/', folder: 'packages/addresses' },
      ],
    });
  });

  test('a set with neither a name nor a URL has none', () => {
    assert.deepEqual(manifestOf([pkg('blueprint.yaml', null)]), { packages: [] });
  });

  test("one that gives no URL has its name, so a built file's package is known", () => {
    const named = [{ ...pkg('blueprint.yaml', null), package: '@x/set' }, pkg('packages/@x/tools/blueprint.yaml', null)];
    assert.deepEqual(manifestOf(named).packages, [{ name: '@x/set', folder: '.' }, { name: '@x/tools', folder: 'packages/@x/tools' }]);
  });

  test('even when every file in it declares its own $id', () => {
    const shared = { relativePath: 'packages/addresses/schemas/address.yaml', url: 'https://example.org/addresses/types/address.yaml' };
    assert.deepEqual(manifestOf([packages[2], shared]).packages, [
      { name: 'addresses', url: 'https://example.org/addresses/', folder: 'packages/addresses' },
    ]);
  });
});

describe('urlFrom', () => {
  const manifest = manifestOf(packages);

  test("gives each file its folder's prefix and its path within the folder", () => {
    for (const { relativePath, url } of docs.filter((d) => d.url)) assert.equal(urlFrom(manifest, { relativePath }), url);
  });

  test("a file in a package's folder belongs to the package, not to the set at .", () => {
    assert.equal(urlFrom(manifest, { relativePath: 'packages/@x/documents/documents-openapi.yaml' }), 'https://example.org/documents/documents-openapi.yaml');
  });

  test("a file in a package that gives no URL has none, not the set's", () => {
    const named = manifestOf([packages[0], pkg('packages/@x/tools/blueprint.yaml', null)]);
    assert.equal(urlFrom(named, { relativePath: 'packages/@x/tools/tools.yaml' }), null);
  });

  test('nothing to go on means no URL', () => {
    assert.equal(urlFrom(null, { relativePath: 'a.yaml' }), null);
    assert.equal(urlFrom({ packages: [] }, { relativePath: 'a.yaml' }), null);
  });

  test("a package's blueprint.yaml has none", () => {
    assert.equal(urlFrom(manifest, packages[0]), null);
  });
});

describe('the artifact carries the manifest', () => {
  test('so the documents extracted from it have their URLs again', () => {
    const set = [
      ...packages.slice(0, 2).map((p) => toDoc(p)),
      ...docs.slice(0, 2).map(({ relativePath, url }) => toDoc({
        relativePath, url, type: 'openapi', content: { openapi: '3.1.0', info: { title: 'T', version: '1' }, paths: {} },
      })),
    ];
    const back = extract(generate(set, 'artifact'), 'docs');
    assert.deepEqual(back.map((d) => d.url), set.map((d) => d.url));
  });

  test('and the package each comes from', () => {
    const set = [
      toDoc({ ...packages[1], package: '@x/documents' }),
      toDoc({
        relativePath: docs[1].relativePath, url: docs[1].url, package: '@x/documents',
        type: 'schema', content: { $defs: {} },
      }),
    ];
    const back = extract(generate(set, 'artifact'), 'docs');
    assert.deepEqual(back.map((d) => d.package), ['@x/documents', '@x/documents']);
  });
});
