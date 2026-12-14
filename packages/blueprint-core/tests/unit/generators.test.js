/**
 * A package's generators (blueprint.yaml, generators): commands that read the
 * set as JSON on stdin, the same input a validator reads, and write the files
 * they add as JSON on stdout. `build` runs the build:validate phase's at its end,
 * once the set it built passes validation, and returns their files, each
 * package's under generated/PACKAGE-NAME/; a phase no function runs yet is
 * refused by the build; and anything wrong with a generator throws, naming
 * its package and command.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from '../../src/index.js';
import { toDoc } from '../../src/doc.js';

/** A generator script: reads the Input from stdin, and prints what `body` returns. */
const script = (body) => `
let text = '';
for await (const chunk of process.stdin) text += chunk;
const input = JSON.parse(text);
const { docs, facts } = input;
process.stdout.write(JSON.stringify(await (async () => { ${body} })()));
`;

/** Writes one file saying how many documents the set has. */
const COUNTS = script("return [{ path: 'count.json', content: JSON.stringify({ documents: docs.length }) }];");

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'package-generators-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A package folder with a package.json and the given files; returns its blueprint.yaml as a document. */
function writePackage(name, files, generators) {
  const dir = join(root, name.replace('/', '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), source);
  }
  return toDoc({
    path: join(dir, 'blueprint.yaml'), relativePath: `packages/${name}/blueprint.yaml`, package: name, type: 'package',
    content: { generators: generators ?? Object.keys(files).map((file) => ({ command: ['node', file], phase: 'build:validate' })) },
  });
}

/** A small contract set the generators read, which passes validation. */
function contracts() {
  return [toDoc({
    path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
    content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: { '/health': { get: { operationId: 'checkHealth', responses: { 200: { description: 'OK' } } } } } },
  })];
}

describe("build's build:validate phase", () => {
  test("runs each package's build:validate-phase generators, its files under generated/PACKAGE-NAME/", () => {
    const pkg = writePackage('@x/tools', { 'generators/count.mjs': COUNTS });
    assert.deepEqual(build([pkg, ...contracts()]).files, [
      { package: '@x/tools', path: 'generated/@x/tools/count.json', content: JSON.stringify({ documents: 2 }) },
    ]);
  });

  test('a generator reads the same input as a validator: the Docs as they are, and the facts', () => {
    const captures = script("(await import('node:fs')).writeFileSync('input.json', JSON.stringify(input)); return [];");
    const pkg = writePackage('@x/tools', { 'v.mjs': captures });
    build([pkg, ...contracts()]).files;
    const input = JSON.parse(readFileSync(join(root, '@x-tools/input.json'), 'utf8'));
    assert.ok(input.docs.some((doc) => doc.model?.servers), 'a Doc with its model');
    assert.ok(input.facts.operations.byId.checkHealth, 'the facts');
  });

  test('two packages each write a file of one name, each in its own folder', () => {
    const one = writePackage('@x/one', { 'g.mjs': COUNTS });
    const two = writePackage('@x/two', { 'g.mjs': COUNTS });
    assert.deepEqual(build([one, two, ...contracts()]).files.map((file) => file.path), ['generated/@x/one/count.json', 'generated/@x/two/count.json']);
  });

  test("don't run when validation reports an error, so nothing is made from contracts known to be wrong", () => {
    const pkg = writePackage('@x/tools', { 'g.mjs': COUNTS });
    const broken = toDoc({
      path: join(root, 'set/broken-openapi.yaml'), relativePath: 'broken-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Broken', version: '1', 'x-domain': 'intake' }, paths: ['not a map'] },
    });
    const built = build([pkg, ...contracts(), broken]);
    assert.ok(built.validation.results.some((result) => result.errors.length > 0));
    assert.deepEqual(built.files, []);
  });

  test('a binary file comes back as base64, marked so', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    const pkg = writePackage('@x/tools', { 'g.mjs': script(`return [{ path: 'logo.png', content: ${JSON.stringify(png)}, encoding: 'base64' }];`) });
    assert.deepEqual(build([pkg, ...contracts()]).files, [{ package: '@x/tools', path: 'generated/@x/tools/logo.png', content: png, encoding: 'base64' }]);
  });
});

describe("what's wrong with a generator throws, naming its package and command", () => {
  const failing = (source, generators) => {
    const pkg = writePackage('@x/tools', source === undefined ? {} : { 'g.mjs': source }, generators);
    return () => build([pkg, ...contracts()]).files;
  };

  test("a program that isn't there", () => {
    assert.throws(failing(undefined, [{ command: ['no-such-program-for-blueprint'], phase: 'build:validate' }]), /@x\/tools's generator no-such-program-for-blueprint couldn't be run/);
  });

  test('a command that exits with an error, with what it said', () => {
    assert.throws(failing("console.error('boom'); process.exit(3);"), /@x\/tools's generator node g\.mjs exited with 3: boom/);
  });

  test("output that isn't a list of files", () => {
    assert.throws(failing(script("return [{ path: 'a.json' }];")), /isn't a list of files/);
  });

  test("a path outside the package's folder", () => {
    assert.throws(failing(script("return [{ path: '../other/a.json', content: '' }];")), /isn't a list of files/);
  });

  test('two files at one path', () => {
    assert.throws(failing(script("return [{ path: 'a.json', content: '1' }, { path: 'a.json', content: '2' }];")), /both write generated\/@x\/tools\/a\.json/);
  });
});

describe('a phase no function runs yet', () => {
  test('is refused by the build, naming the generator', () => {
    const pkg = writePackage('@x/tools', { 'g.mjs': COUNTS }, [{ command: ['node', 'g.mjs'], phase: 'build:load' }]);
    assert.throws(() => build([pkg, ...contracts()]), /Generators in the build:load phase aren't run yet: @x\/tools's node g\.mjs \(build:load\)/);
  });
});
