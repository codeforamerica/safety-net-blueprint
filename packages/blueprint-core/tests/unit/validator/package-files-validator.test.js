/**
 * A package's package.json `files` has to publish what the package needs:
 * its blueprint.yaml, its sources and the files its validators run.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unpublishedFiles } from '../../../src/validator/package-files-validator.js';
import { toDoc } from '../../../src/doc.js';

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'package-files-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A package with this package.json `files` and blueprint.yaml content; returns its blueprint.yaml as a document. */
function packageWith(files, content = { sources: ['contracts'], validators: [{ command: ['node', 'validators/check.js'] }] }) {
  mkdirSync(join(root, 'validators'), { recursive: true });
  writeFileSync(join(root, 'validators/check.js'), '');
  mkdirSync(join(root, 'contracts/schemas'), { recursive: true });
  writeFileSync(join(root, 'contracts/permits-openapi.yaml'), '');
  writeFileSync(join(root, 'contracts/schemas/permit.yaml'), '');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@x/permits', ...(files ? { files } : {}) }));
  return toDoc({ path: join(root, 'blueprint.yaml'), relativePath: 'blueprint.yaml', package: '@x/permits', type: 'package', content });
}

const found = (doc) => unpublishedFiles({ docs: [doc] }).map(({ rule, path }) => ({ rule, path }));

test('a package that publishes what it needs has no finding', () => {
  assert.deepEqual(found(packageWith(['blueprint.yaml', 'contracts/', 'validators/'])), []);
});

test("its blueprint.yaml, a source and a validator's file left out are each reported, where they're named", () => {
  const doc = packageWith(['README.md']);
  assert.deepEqual(found(doc), [
    { rule: 'unpublished-file', path: doc.path },
    { rule: 'unpublished-file', path: `${doc.path}#/sources/0` },
    { rule: 'unpublished-file', path: `${doc.path}#/validators/0/command/1` },
  ]);
});

test('a file named directly in files counts', () => {
  assert.deepEqual(found(packageWith(['blueprint.yaml', './contracts', 'validators/check.js'])), []);
});

test("a command's program isn't a file of the package, so it isn't checked", () => {
  assert.deepEqual(found(packageWith(['blueprint.yaml', 'contracts'], { sources: ['contracts'], validators: [{ command: ['node', '-e', "process.stdout.write('[]')"] }] })), []);
});

test('a package.json without files publishes everything', () => {
  assert.deepEqual(found(packageWith(null)), []);
});

test('patterns in files are matched as npm matches them', () => {
  assert.deepEqual(found(packageWith(['blueprint.yaml', 'contracts/**/*.yaml', 'validators/*.js'])), []);
});

test("a pattern that leaves out part of a source reports the source, naming what's left out", () => {
  const doc = packageWith(['blueprint.yaml', 'contracts/*.yaml', 'validators/']);
  const findings = unpublishedFiles({ docs: [doc] });
  assert.deepEqual(findings.map(({ rule, path }) => ({ rule, path })), [{ rule: 'unpublished-file', path: `${doc.path}#/sources/0` }]);
  assert.match(findings[0].message, /leaves out contracts\/schemas\/permit\.yaml/);
});

test("a build's copy of a blueprint.yaml, with no package.json of its own beside it, isn't checked", () => {
  const built = toDoc({ path: join(root, 'build/packages/@x/permits/blueprint.yaml'), relativePath: 'packages/@x/permits/blueprint.yaml', package: '@x/permits', type: 'package', content: { sources: ['contracts'] } });
  assert.deepEqual(found(built), []);
});

test("a generator's file left out is reported too, where it's named", () => {
  mkdirSync(join(root, 'generators'), { recursive: true });
  writeFileSync(join(root, 'generators/tools.js'), '');
  const doc = packageWith(['blueprint.yaml', 'contracts/'], { sources: ['contracts'], generators: [{ command: ['node', 'generators/tools.js'], phase: 'build:validate' }] });
  assert.deepEqual(found(doc), [{ rule: 'unpublished-file', path: `${doc.path}#/generators/0/command/1` }]);
});
