/**
 * blueprint-scaffold-project writes a new project's blueprint.yaml,
 * package.json and contracts folder: with --url, a package other projects
 * use; without it, a contract set of one's own.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { scaffoldProject } from '../../scripts/scaffold-project.js';

const SCRIPT = new URL('../../scripts/scaffold-project.js', import.meta.url).pathname;

let out;
beforeEach(() => { out = realpathSync(mkdtempSync(join(tmpdir(), 'scaffold-project-'))); });
afterEach(() => rmSync(out, { recursive: true, force: true }));

test('with --url, writes a package: blueprint.yaml with its URL, package.json and contracts/', () => {
  scaffoldProject({ name: '@x/permits', url: 'https://example.org/permits/', out });
  const blueprint = yaml.load(readFileSync(join(out, 'blueprint.yaml'), 'utf8'));
  const pkg = JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'));
  assert.deepEqual(blueprint.sources, ['contracts']);
  assert.equal(blueprint.url, 'https://example.org/permits/');
  assert.equal(pkg.name, '@x/permits');
  assert.deepEqual(pkg.files, ['blueprint.yaml', 'contracts/']);
  assert.match(pkg.peerDependencies['@codeforamerica/blueprint-core'], /^>=\d+\.\d+\.\d+$/);
  assert.ok(existsSync(join(out, 'contracts')));
});

test('without --url, writes a set of its own, with no URL and a comment saying when to add one', () => {
  scaffoldProject({ name: '@x/benefits', out });
  const text = readFileSync(join(out, 'blueprint.yaml'), 'utf8');
  assert.equal(yaml.load(text).url, undefined);
  assert.match(text, /For a package other projects use, add the URL prefix/);
});

test("shows the outputs.generators setting, commented out, since a package can't make it", () => {
  scaffoldProject({ name: '@x/benefits', out });
  const text = readFileSync(join(out, 'blueprint.yaml'), 'utf8');
  assert.equal(yaml.load(text).outputs, undefined);
  assert.match(text, /^# outputs:\n#   generators: generated$/m);
});

test("refuses to overwrite a package.json that's there", () => {
  writeFileSync(join(out, 'package.json'), '{}');
  assert.throws(() => scaffoldProject({ name: '@x/permits', out }), /already there/);
  assert.equal(readFileSync(join(out, 'package.json'), 'utf8'), '{}');
});

test("refuses a name that isn't an npm name, and a URL without a trailing slash", () => {
  assert.throws(() => scaffoldProject({ name: 'Permits Package', out }), /npm package name/);
  assert.throws(() => scaffoldProject({ name: '@x/permits', url: 'https://example.org/permits', out }), /ending in "\/"/);
});

test('runs as a command, and --help explains each argument', () => {
  const said = execFileSync(process.execPath, [SCRIPT, '--name', '@x/permits', '--out', out], { encoding: 'utf8' });
  assert.match(said, /Wrote .*blueprint\.yaml/);
  const help = execFileSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' });
  assert.match(help, /--name <npm-name>.*\n.*how other projects install it/);
  assert.match(help, /--url <prefix> +Only for a package other projects use/);
});

test('without --name, says it is required and shows the help', () => {
  const { status, stderr, stdout } = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(status, 1);
  assert.match(stderr, /--name is required/);
  assert.match(stdout, /Usage:/);
});
