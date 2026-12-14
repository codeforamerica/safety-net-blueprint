/**
 * What npm publishes of a package, by its package.json `files`, as npm's own
 * packer decides it: one test for each rule.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { publishedBy } from '../../src/npm-files.js';

let dir;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'npm-files-')));
  mkdirSync(join(dir, 'contracts/schemas'), { recursive: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const published = (pkg, path) => publishedBy(pkg, dir)(path);

test('without files, everything is published', () => {
  assert.equal(published({}, 'anything/at/all.js'), true);
});

test('a folder entry publishes everything under it', () => {
  assert.equal(published({ files: ['contracts'] }, 'contracts/schemas/permit.yaml'), true);
  assert.equal(published({ files: ['contracts/'] }, 'contracts/schemas/permit.yaml'), true);
  assert.equal(published({ files: ['contracts'] }, 'validators/check.js'), false);
});

test('a pattern publishes what it matches, and a name with no / matches at any depth', () => {
  assert.equal(published({ files: ['contracts/*.yaml'] }, 'contracts/permits-openapi.yaml'), true);
  assert.equal(published({ files: ['contracts/*.yaml'] }, 'contracts/schemas/permit.yaml'), false);
  assert.equal(published({ files: ['*.yaml'] }, 'contracts/schemas/permit.yaml'), true);
});

test('an entry starting with ! excludes what it matches, the last matching entry deciding', () => {
  assert.equal(published({ files: ['contracts', '!contracts/schemas'] }, 'contracts/schemas/permit.yaml'), false);
  assert.equal(published({ files: ['contracts', '!contracts/schemas'] }, 'contracts/permits-openapi.yaml'), true);
  assert.equal(published({ files: ['!contracts/schemas', 'contracts'] }, 'contracts/schemas/permit.yaml'), true);
});

test('package.json, a README, COPYING, LICENSE or LICENCE, main, browser and bin are always published', () => {
  const pkg = { files: ['contracts'], main: 'index.js', browser: './browser.js', bin: { tool: 'bin/tool.js' } };
  for (const path of ['package.json', 'README.md', 'readme', 'COPYING', 'LICENSE', 'licence.txt', 'index.js', 'browser.js', 'bin/tool.js']) {
    assert.equal(published(pkg, path), true, path);
  }
  assert.equal(published(pkg, 'docs/README.md'), false);
});

test('an entry naming a file that exists is published even when a later ! entry matches it', () => {
  writeFileSync(join(dir, 'contracts/schemas/permit.yaml'), '');
  assert.equal(published({ files: ['contracts/schemas/permit.yaml', '!contracts/schemas'] }, 'contracts/schemas/permit.yaml'), true);
});

test('.git and node_modules at the root, any .npmrc, and the lock files are never published', () => {
  const pkg = { files: ['*', '.git', 'node_modules', '.npmrc', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'] };
  for (const path of ['.git/config', 'node_modules/x/index.js', '.npmrc', 'contracts/.npmrc', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']) {
    assert.equal(published(pkg, path), false, path);
  }
  assert.equal(published(pkg, 'contracts/node_modules/x.yaml'), true, 'node_modules below the root is a matter of files');
});
