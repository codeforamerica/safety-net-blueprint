/**
 * The environments blueprint-release is given, and what each is called
 * (scripts/lib/environments.js).
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { environmentName, environmentsOf } from '../../scripts/lib/environments.js';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'environments-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const OVERLAY = 'overlay: 1.0.0\ninfo: { title: Sign in, version: 1.0.0 }\nactions: []\n';

/** An environment's folder, with a .env and these overlays. */
function folder(name, overlays = []) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.env'), `INTAKE_URL=https://${name}.example.gov\n`);
  for (const overlay of overlays) writeFileSync(join(dir, overlay), OVERLAY);
  return dir;
}

describe('environmentName', () => {
  test('NAME.env is NAME', () => assert.equal(environmentName('environments/production.env'), 'production'));
  test('.env.NAME is NAME, as Vite names a mode\'s file', () => assert.equal(environmentName('environments/.env.production'), 'production'));
  test("a plain .env is its folder's name", () => assert.equal(environmentName('environments/staging/.env'), 'staging'));
  test("a file that doesn't name one is refused, saying how", () => {
    assert.throws(() => environmentName('environments/values.txt'), /doesn't name its environment\. Call it NAME\.env or \.env\.NAME/);
  });
});

describe('environmentsOf', () => {
  test('a folder is an environment of its name, its values its .env, each .yaml in it an overlay, in name order', () => {
    const [environment] = environmentsOf({ environment: [folder('dev-browser-hybrid', ['b-sign-in.yaml', 'a-first.yaml'])] });
    assert.equal(environment.name, 'dev-browser-hybrid');
    assert.match(environment.envFile, /INTAKE_URL=https:\/\/dev-browser-hybrid/);
    assert.equal(environment.overlays.length, 2);
  });

  test('several folders are several environments', () => {
    assert.deepEqual(environmentsOf({ environment: [folder('a'), folder('b')] }).map((e) => e.name), ['a', 'b']);
  });

  test("an env file is one environment, named after it, with the overlays given", () => {
    writeFileSync(join(root, 'production.env'), 'INTAKE_URL=https://intake.example.gov\n');
    writeFileSync(join(root, 'sign-in.yaml'), OVERLAY);
    const [environment] = environmentsOf({ envVariables: join(root, 'production.env'), envOverlay: [join(root, 'sign-in.yaml')] });
    assert.equal(environment.name, 'production');
    assert.equal(environment.overlays.length, 1);
  });

  test("a plain .env given as a file is named after its folder, as the folder would be", () => {
    assert.equal(environmentsOf({ envVariables: join(folder('staging'), '.env') })[0].name, 'staging');
  });

  test('both ways at once is refused', () => {
    assert.throws(() => environmentsOf({ environment: [folder('a')], envVariables: join(folder('b'), '.env') }), /as folders \(--environment\) or as one environment's files/);
  });

  test('neither is refused, saying how to name one', () => {
    assert.throws(() => environmentsOf({}), /Name the environment to release for/);
  });

  test('a folder without a .env is refused', () => {
    mkdirSync(join(root, 'empty'));
    assert.throws(() => environmentsOf({ environment: [join(root, 'empty')] }), /has no \.env/);
  });

  test("dist is refused, since a release's output keeps it for post-release", () => {
    assert.throws(() => environmentsOf({ environment: [folder('dist')] }), /named dist, which a release keeps for other things/);
  });

  test('two environments of one name are refused, naming both', () => {
    const a = folder('one/prod');
    const b = folder('two/prod');
    assert.throws(() => environmentsOf({ environment: [a, b] }), /are both environment prod/);
  });
});
