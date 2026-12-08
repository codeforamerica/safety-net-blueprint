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

const docs = [
  { relativePath: 'domains/intake/intake-openapi.yaml', url: 'https://example.org/intake/domains/intake/intake-openapi.yaml' },
  { relativePath: 'packages/@x/documents/schemas/document.yaml', url: 'https://example.org/documents/schemas/document.yaml' },
  { relativePath: 'packages/addresses/address.yaml', url: 'https://example.org/addresses/address.yaml' },
  { relativePath: 'domains/intake/intake-events-asyncapi.yaml', url: null },
];

describe('manifestOf', () => {
  test('one entry per folder holding files with a URL, the set itself at .', () => {
    assert.deepEqual(manifestOf(docs), {
      packages: [
        { url: 'https://example.org/intake/', folder: '.' },
        { name: '@x/documents', url: 'https://example.org/documents/', folder: 'packages/@x/documents' },
        { name: 'addresses', url: 'https://example.org/addresses/', folder: 'packages/addresses' },
      ],
    });
  });

  test('a set whose files have no URL has none', () => {
    assert.deepEqual(manifestOf([{ relativePath: 'a-openapi.yaml', url: null }]), { packages: [] });
  });
});

describe('urlFrom', () => {
  const manifest = manifestOf(docs);

  test("gives each file its folder's prefix and its path within the folder", () => {
    for (const { relativePath, url } of docs.filter((d) => d.url)) assert.equal(urlFrom(manifest, relativePath), url);
  });

  test("a file in a package's folder belongs to the package, not to the set at .", () => {
    assert.equal(urlFrom(manifest, 'packages/@x/documents/documents-openapi.yaml'), 'https://example.org/documents/documents-openapi.yaml');
  });

  test('nothing to go on means no URL', () => {
    assert.equal(urlFrom(null, 'a.yaml'), null);
    assert.equal(urlFrom({ packages: [] }, 'a.yaml'), null);
  });
});

describe('the artifact carries the manifest', () => {
  test('so the documents extracted from it have their URLs again', () => {
    const set = docs.slice(0, 2).map(({ relativePath, url }) => toDoc({
      relativePath, url, type: 'openapi', content: { openapi: '3.1.0', info: { title: 'T', version: '1' }, paths: {} },
    }));
    const back = extract(generate(set, 'artifact'), 'docs');
    assert.deepEqual(back.map((d) => d.url), set.map((d) => d.url));
  });
});
