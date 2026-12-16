/**
 * blueprint-dereference: a build or release, copied with each contract's
 * $refs inlined, leaving out what generators made for people.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import yaml from 'js-yaml';
import { dereferenceFolder } from '../../scripts/dereference.js';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'dereference-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A build: an API referring to a schema beside it, a page in dist, and the manifest naming dist. */
function writeBuild(dir) {
  mkdirSync(join(dir, '.blueprint'), { recursive: true });
  writeFileSync(join(dir, '.blueprint/manifest.yaml'), 'dist: dist\npackages: []\n');
  writeFileSync(join(dir, 'intake-openapi.yaml'), yaml.dump({
    openapi: '3.1.0',
    info: { title: 'Intake', version: '1.0.0' },
    paths: {},
    components: { schemas: { Application: { $ref: './application.yaml' } } },
  }));
  writeFileSync(join(dir, 'application.yaml'), yaml.dump({ type: 'object', properties: { id: { type: 'string' } } }));
  mkdirSync(join(dir, 'dist/@x/tools'), { recursive: true });
  writeFileSync(join(dir, 'dist/@x/tools/index.html'), '<p>For people</p>');
}

test('each contract is written with its $refs inlined, at its own path, with the manifest', async () => {
  writeBuild(join(root, 'build'));
  await dereferenceFolder(join(root, 'build'), join(root, 'out'));
  const api = yaml.load(readFileSync(join(root, 'out/intake-openapi.yaml'), 'utf8'));
  assert.deepEqual(api.components.schemas.Application, { type: 'object', properties: { id: { type: 'string' } } });
  assert.ok(existsSync(join(root, 'out/.blueprint/manifest.yaml')));
});

test("what generators made for people, in the manifest's dist, isn't copied", async () => {
  writeBuild(join(root, 'build'));
  await dereferenceFolder(join(root, 'build'), join(root, 'out'));
  assert.equal(existsSync(join(root, 'out/dist')), false);
});

test("a folder that isn't a build or release is refused", async () => {
  mkdirSync(join(root, 'src'));
  await assert.rejects(dereferenceFolder(join(root, 'src'), join(root, 'out')), /isn't a build or a release: it has no \.blueprint\/manifest\.yaml/);
});
