/**
 * Integration tests for blueprint-build with contract packages.
 *
 * A set uses a contract package by listing it as an npm dependency; the
 * package has a blueprint.yaml naming its source folders and URL prefix. The
 * build writes each package's files under packages/<package name>/ and turns
 * each $ref to a package file's URL into a relative path, so the build reads
 * file by file and bundles without downloading anything.
 *
 * The set here, intake, uses @x/documents, which uses @x/addresses.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { dereferenceFolder } from '../../scripts/dereference.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = join(__dirname, '../../scripts/build.js');

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : yaml.dump(content));
}

describe('blueprint-build with contract packages', () => {
  let dir;
  let set;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'build-packages-'));
    set = join(dir, 'intake');

    write(join(set, 'package.json'), JSON.stringify({ name: 'intake', dependencies: { '@x/documents': '1.0.0' } }));
    write(join(set, 'blueprint.yaml'), { sources: ['contracts'], url: 'https://example.org/intake/' });
    write(join(set, 'contracts/intake-openapi.yaml'), {
      openapi: '3.1.0',
      info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
      paths: {
        '/documents/{documentId}': {
          get: {
            operationId: 'getDocument',
            parameters: [{ name: 'documentId', in: 'path', required: true, schema: { type: 'string' } }],
            responses: {
              200: {
                description: 'The document.',
                content: { 'application/json': { schema: { $ref: 'https://example.org/documents/schemas/document.yaml#/Document' } } },
              },
              // The framework's, beside the packages'.
              404: { $ref: 'https://contracts.codeforamerica.org/core/components/responses.yaml#/NotFound' },
            },
          },
        },
      },
    });

    const documents = join(set, 'node_modules/@x/documents');
    write(join(documents, 'package.json'), JSON.stringify({ name: '@x/documents', version: '1.0.0', dependencies: { '@x/addresses': '1.0.0' } }));
    write(join(documents, 'blueprint.yaml'), { sources: ['contracts'], url: 'https://example.org/documents/' });
    write(join(documents, 'contracts/schemas/document.yaml'), {
      Document: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          mailedTo: { $ref: 'https://example.org/addresses/schemas/address.yaml#/Address' },
        },
      },
    });

    const addresses = join(set, 'node_modules/@x/addresses');
    write(join(addresses, 'package.json'), JSON.stringify({ name: '@x/addresses', version: '2.0.0' }));
    write(join(addresses, 'blueprint.yaml'), { url: 'https://example.org/addresses/' });
    write(join(addresses, 'schemas/address.yaml'), {
      Address: { type: 'object', properties: { city: { type: 'string' } } },
    });
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const buildFrom = (spec, out, ...args) =>
    spawnSync(process.execPath, [BUILD, `--spec=${spec}`, `--out=${out}`, ...args], { encoding: 'utf8' });
  const build = (out, ...args) => buildFrom(join(set, 'blueprint.yaml'), out, ...args);
  const read = (out, path) => yaml.load(readFileSync(join(out, path), 'utf8'));
  // A package's blueprint.yaml, written with the build, states its URL prefix,
  // and the framework's schemas give example URLs; neither is a $ref left over.
  const urlsLeft = (out) =>
    readdirSync(out, { recursive: true })
      .filter((path) => path.endsWith('.yaml') && !path.startsWith('.blueprint/') && basename(path) !== 'blueprint.yaml')
      .filter((path) => !path.startsWith('packages/@codeforamerica/blueprint-core/'))
      .filter((path) => readFileSync(join(out, path), 'utf8').includes('https://example.org/'));

  test("writes each package's files under packages/<package name>/, a dependency's dependency included", () => {
    const out = join(dir, 'out');
    const { status, stderr, stdout } = build(out);
    assert.equal(status, 0, stderr || stdout);
    assert.ok(existsSync(join(out, 'intake-openapi.yaml')));
    assert.ok(existsSync(join(out, 'packages/@x/documents/schemas/document.yaml')));
    assert.ok(existsSync(join(out, 'packages/@x/addresses/schemas/address.yaml')));
  });

  test("turns each $ref to a package file's URL into a relative path", () => {
    const out = join(dir, 'out');
    const schema = read(out, 'intake-openapi.yaml').paths['/documents/{documentId}'].get.responses['200'].content['application/json'].schema;
    assert.equal(schema.$ref, 'packages/@x/documents/schemas/document.yaml#/Document');
    assert.equal(
      read(out, 'packages/@x/documents/schemas/document.yaml').Document.properties.mailedTo.$ref,
      '../../addresses/schemas/address.yaml#/Address',
    );
    assert.deepEqual(urlsLeft(out), []);
  });

  test("dereferenced, it inlines what the packages' files hold", async () => {
    const built = join(dir, 'out-to-dereference');
    const { status, stderr, stdout } = build(built);
    assert.equal(status, 0, stderr || stdout);
    const out = join(dir, 'out-dereferenced');
    await dereferenceFolder(built, out);
    const schema = read(out, 'intake-openapi.yaml').paths['/documents/{documentId}'].get.responses['200'].content['application/json'].schema;
    assert.deepEqual(schema.properties.mailedTo, { type: 'object', properties: { city: { type: 'string' } } });
    assert.deepEqual(urlsLeft(out), []);
  });

  // The set's own folder, which has its blueprint.yaml, is refused
  // (build-settings.test.js).
  test('given its contracts folder instead, the set uses no packages, and its $ref to one fails, naming the URL', () => {
    const { status, stdout } = buildFrom(join(set, 'contracts'), join(dir, 'out-folder'));
    assert.equal(status, 1);
    assert.match(stdout, /\$ref "https:\/\/example\.org\/documents\/schemas\/document\.yaml#\/Document" names no file in the contract set or the packages it uses\./);
  });
});
