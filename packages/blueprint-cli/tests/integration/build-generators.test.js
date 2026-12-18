/**
 * blueprint-build writes what installed packages' build:validate-phase generators
 * make for people, each package's files under dist/PACKAGE-NAME/, a binary
 * file decoded from base64; and writes none of them when validation fails.
 * blueprint-release writes what release-phase generators add, the set's own
 * among them, found from the build by the name its manifest gives the set.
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
const RELEASE = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/release.js');
const release = (...args) => spawnSync(process.execPath, [RELEASE, ...args], { encoding: 'utf8' });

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
  writeFileSync(join(pkg, 'generators/released.mjs'), "process.stdout.write(JSON.stringify([{ path: 'released.txt', content: 'released' }]));");
  writeFileSync(join(pkg, 'blueprint.yaml'), 'sources: [contracts]\nurl: https://example.org/pkg/\ngenerators:\n  - command: [node, generators/files.mjs]\n    phase: build:validate\n  - command: [node, generators/released.mjs]\n    phase: release\n');
});
after(() => rmSync(dirname(pkg), { recursive: true, force: true }));

test("a build:validate-phase generator's files are written under dist/PACKAGE-NAME/, binary ones decoded", () => {
  const out = join(pkg, 'build');
  const { status, stderr } = build(`--spec=${join(pkg, 'blueprint.yaml')}`, `--out=${out}`);
  assert.equal(status, 0, stderr);
  assert.equal(readFileSync(join(out, 'dist/@x/pkg/hello.txt'), 'utf8'), 'hello');
  assert.deepEqual([...readFileSync(join(out, 'dist/@x/pkg/logo.png'))], [0x89, 0x50, 0x4e, 0x47]);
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
  assert.equal(existsSync(join(out, 'dist')), false);
});

test("a release-phase generator's files are written in the release, not the build, which leaves out the build's", () => {
  const built = join(pkg, 'build-for-release');
  assert.equal(build(`--spec=${join(pkg, 'blueprint.yaml')}`, `--out=${built}`).status, 0);
  assert.equal(existsSync(join(built, 'dist/@x/pkg/released.txt')), false);
  // Released for test, named after its env file, in its folder of --out.
  const releases = join(pkg, 'released');
  const out = join(releases, 'test');
  writeFileSync(join(pkg, 'test.env'), 'PLATFORM_URL=https://platform.example.gov\n');
  const { status, stderr, stdout } = release(`--spec=${built}`, `--out=${releases}`, `--env-variables=${join(pkg, 'test.env')}`);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Generators wrote 1 file\(s\)/);
  assert.equal(readFileSync(join(out, 'dist/@x/pkg/released.txt'), 'utf8'), 'released');
  assert.equal(existsSync(join(out, 'dist/@x/pkg/hello.txt')), false, "the build's files for people aren't released");
});

