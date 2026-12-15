/**
 * blueprint-build writes what installed packages' build:validate-phase generators
 * add, each package's files under generated/PACKAGE-NAME/, a binary file
 * decoded from base64; and writes none of them when validation fails.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const BUILD = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/build.js');
const build = (...args) => spawnSync(process.execPath, [BUILD, ...args], { encoding: 'utf8' });

const GENERATOR = `
process.stdout.write(JSON.stringify([
  { path: 'hello.txt', content: 'hello' },
  { path: 'logo.png', content: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'), encoding: 'base64' },
]));
`;

let pkg;
before(() => {
  pkg = join(mkdtempSync(join(tmpdir(), 'build-generators-')), 'pkg');
  mkdirSync(join(pkg, 'contracts'), { recursive: true });
  mkdirSync(join(pkg, 'generators'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@x/pkg', files: ['blueprint.yaml', 'contracts/', 'generators/'] }));
  writeFileSync(join(pkg, 'generators/files.mjs'), GENERATOR);
  writeFileSync(join(pkg, 'blueprint.yaml'), 'sources: [contracts]\nurl: https://example.org/pkg/\ngenerators:\n  - command: [node, generators/files.mjs]\n    phase: build:validate\n');
});
after(() => rmSync(dirname(pkg), { recursive: true, force: true }));

test("a build:validate-phase generator's files are written under generated/PACKAGE-NAME/, binary ones decoded", () => {
  const out = join(pkg, 'build');
  const { status, stderr } = build(`--spec=${join(pkg, 'blueprint.yaml')}`, `--out=${out}`);
  assert.equal(status, 0, stderr);
  assert.equal(readFileSync(join(out, 'generated/@x/pkg/hello.txt'), 'utf8'), 'hello');
  assert.deepEqual([...readFileSync(join(out, 'generated/@x/pkg/logo.png'))], [0x89, 0x50, 0x4e, 0x47]);
});

test("when validation fails, the generators don't run, and the build says so", () => {
  // Valid OpenAPI, but against the blueprint's API rules (a POST needs a
  // request body), so the build still writes its contracts and fails after.
  writeFileSync(join(pkg, 'contracts/broken-openapi.yaml'), 'openapi: 3.1.0\ninfo: { title: Broken, version: "1", x-domain: broken }\npaths:\n  /things:\n    post:\n      operationId: createThing\n      responses:\n        "201": { description: Created }\n');
  const out = join(pkg, 'build-broken');
  const { status, stdout } = build(`--spec=${join(pkg, 'blueprint.yaml')}`, `--out=${out}`);
  rmSync(join(pkg, 'contracts/broken-openapi.yaml'));
  assert.notEqual(status, 0);
  assert.match(stdout, /The build:validate phase's generators didn't run, since validation failed/);
  assert.equal(existsSync(join(out, 'generated')), false);
});
