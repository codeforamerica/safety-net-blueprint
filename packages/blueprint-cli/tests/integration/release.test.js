/**
 * blueprint-release, end to end: a build from blueprint-build, released for
 * one environment without building again. The environment's overlay changes
 * only how callers sign in; its env file fills in every `${VAR}` the build
 * carried through.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = join(__dirname, '../../scripts/build.js');
const RESOLVE = join(__dirname, '../../scripts/resolve.js');
const RELEASE = join(__dirname, '../../scripts/release.js');

const DEMO = 'domains/demo/demo-openapi.yaml';

/** A contract set of one API, with the description given and a schema's `maximum`, either of which may hold a placeholder. */
function contractsWith({ description = 'Demo.', maximum = 10 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'release-contracts-'));
  mkdirSync(join(dir, 'domains/demo'), { recursive: true });
  writeFileSync(join(dir, DEMO), yaml.dump({
    openapi: '3.1.0',
    info: { title: 'Demo', version: '1.0.0', 'x-domain': 'demo', description },
    paths: {},
    components: { schemas: { Count: { type: 'integer', maximum } } },
  }), 'utf8');
  return dir;
}

/** An environment overlay changing the file it extends with the actions given. */
function overlayWith(file, actions) {
  const path = join(mkdtempSync(join(tmpdir(), 'release-overlay-')), 'production.yaml');
  writeFileSync(path, yaml.dump({ overlay: '1.0.0', info: { title: 'Production', version: '1.0.0' }, extends: file, actions }), 'utf8');
  return path;
}

const SCHEMES = 'https://blueprint.codeforamerica.org/core/components/security-schemes.yaml';
const SIGN_IN = [
  { target: '$', update: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
  { target: '$.callerId', remove: true },
];

// Where each context is, which every environment's env file gives: the demo
// API's, and the framework's platform, which every set has.
const ADDRESSES = 'PLATFORM_URL=http://localhost:1080/platform\n';
const DEMO_URL = `${ADDRESSES}DEMO_URL=http://localhost:1080/demo\n`;

function envFileWith(contents) {
  const path = join(mkdtempSync(join(tmpdir(), 'release-env-')), 'production.env');
  writeFileSync(path, contents, 'utf8');
  return path;
}

const run = (script, args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

/** The build: blueprint-build. */
function build(specDir) {
  const out = mkdtempSync(join(tmpdir(), 'release-build-'));
  const result = run(BUILD, [`--spec=${specDir}`, `--out=${out}`]);
  assert.equal(result.status, 0, result.stderr);
  return out;
}

/**
 * The build released for an environment: by default one that gives only the
 * demo API's address. Its env file is production.env, so the release is in
 * the production folder of --out.
 */
function release(buildDir, { overlay = null, envFile = envFileWith(DEMO_URL), env = {} } = {}) {
  const releases = join(mkdtempSync(join(tmpdir(), 'release-out-')), 'released');
  const args = [`--spec=${buildDir}`, `--out=${releases}`, `--env-variables=${envFile}`];
  if (overlay) args.push(`--env-overlay=${overlay}`);
  return { ...run(RELEASE, args, env), out: join(releases, 'production') };
}

const read = (dir, path = DEMO) => yaml.load(readFileSync(join(dir, path), 'utf8'));
const files = (dir) => readdirSync(dir, { recursive: true }).filter((f) => !f.endsWith('/')).sort();

describe('blueprint-release', () => {
  test('with no overlay, every domain API requires the build\'s sign-in', () => {
    const built = build(contractsWith());
    assert.equal(read(built).security, undefined, 'the build requires no sign-in yet');

    const result = release(built);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read(result.out).security, [{ callerId: [] }]);
  });

  test('its overlay changes how callers sign in, and every domain API requires that', () => {
    const result = release(build(contractsWith()), { overlay: overlayWith(SCHEMES, SIGN_IN) });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read(result.out).security, [{ bearerAuth: [] }]);
  });

  test('refuses an overlay that changes anything else, and writes nothing', () => {
    const elsewhere = overlayWith(DEMO, [{ target: '$.info', update: { description: 'Production.' } }]);
    const result = release(build(contractsWith()), { overlay: elsewhere });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /changes only how callers sign in/);
    assert.equal(existsSync(result.out), false);
  });

  test('leaves the build as it was, for the next environment', () => {
    const built = build(contractsWith());
    const before = readFileSync(join(built, DEMO), 'utf8');
    release(built, { overlay: overlayWith(SCHEMES, SIGN_IN) });

    assert.equal(readFileSync(join(built, DEMO), 'utf8'), before);
  });

  test('writes every file the build has', () => {
    const built = build(contractsWith());
    assert.deepEqual(files(release(built).out), files(built));
  });

  test('refuses to write over the build', () => {
    const built = build(contractsWith());
    const result = run(RELEASE, [`--spec=${built}`, `--out=${built}`, `--env-variables=${envFileWith(DEMO_URL)}`]);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /apart from the build/);
  });

  test('blueprint-resolve, blueprint-build\'s deprecated former name, builds the same and says so', () => {
    const contracts = contractsWith();
    const out = mkdtempSync(join(tmpdir(), 'release-build-'));
    const result = run(RESOLVE, [`--spec=${contracts}`, `--out=${out}`]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /blueprint-resolve is deprecated.*blueprint-build/);
    assert.deepEqual(read(out), read(build(contracts)));
  });

  test('blueprint-build ignores --resolve, which it no longer needs, and says so', () => {
    const contracts = contractsWith();
    const out = mkdtempSync(join(tmpdir(), 'release-build-'));
    const result = run(BUILD, [`--spec=${contracts}`, `--out=${out}`, '--resolve']);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /--resolve is no longer needed/);
    assert.deepEqual(read(out), read(build(contracts)));
  });

  test('blueprint-build takes no environment', () => {
    const out = mkdtempSync(join(tmpdir(), 'release-build-'));
    const result = run(BUILD, [`--spec=${contractsWith()}`, `--out=${out}`, `--env-overlay=${overlayWith(SCHEMES, SIGN_IN)}`]);

    assert.notEqual(result.status, 0);
    assert.match(result.stderr + result.stdout, /env-overlay/);
  });
});

describe('the env file fills in every ${VAR}', () => {
  test('the build gives an API its context\'s address as one, and the release fills it in', () => {
    const built = build(contractsWith());
    assert.deepEqual(read(built).servers, [{ url: '${DEMO_URL}' }]);

    const result = release(built, { envFile: envFileWith(`${ADDRESSES}DEMO_URL=https://api.example.gov/demo\n`) });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read(result.out).servers, [{ url: 'https://api.example.gov/demo' }]);
  });

  test('one the contract carries as written is filled in too', () => {
    const result = release(build(contractsWith({ description: 'Served by ${OPERATOR}.' })), { envFile: envFileWith(`${DEMO_URL}OPERATOR=the state\n`) });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(result.out).info.description, 'Served by the state.');
  });

  test('a whole-value ${VAR} takes its value\'s type', () => {
    // A number where OpenAPI takes one: a string field, such as a description,
    // given a number would no longer be valid OpenAPI, so nothing is released.
    const result = release(build(contractsWith({ maximum: '${LIMIT}' })), { envFile: envFileWith(`${DEMO_URL}LIMIT=150\n`) });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(result.out).components.schemas.Count.maximum, 150);
  });

  test('the process environment overrides a value the file declares', () => {
    const result = release(build(contractsWith()), {
      envFile: envFileWith(`${ADDRESSES}DEMO_URL=https://from-the-file\n`), env: { DEMO_URL: 'https://from-the-environment' },
    });
    assert.equal(read(result.out).servers[0].url, 'https://from-the-environment');
  });

  test('one with no value stops the release, and nothing is written', () => {
    // A machine's own variable never fills one in: the file declares the names.
    const result = release(build(contractsWith({ description: '${HOME}' })), { envFile: envFileWith(`${DEMO_URL}OTHER=1\n`) });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No value for \$\{HOME\}/);
    assert.equal(existsSync(result.out), false);
  });
});
