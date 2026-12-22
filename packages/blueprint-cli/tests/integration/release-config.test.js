/**
 * What a release carries of its environment's config, in config/: its
 * routing, checked against the release, with each module it names bundled
 * with what it imports, wherever that is; its other config files as they are;
 * and not its values or its overlays, which the release has applied.
 */

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { discover } from '@codeforamerica/blueprint-core';
import { buildDir, environmentsDir } from '@codeforamerica/blueprint-harness/paths.js';

const RELEASE = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/release.js');
const release = (...args) => spawnSync(process.execPath, [RELEASE, ...args], { encoding: 'utf8' });

const OVERLAY = { overlay: '1.0.0', info: { title: 'Sign in', version: '1.0.0' }, extends: 'https://blueprint.codeforamerica.org/core/components/security-schemes.yaml', actions: [] };

let root;
let folder;
before(() => {
  root = mkdtempSync(join(tmpdir(), 'release-config-'));
  // An adapter outside the environment's folder, importing a module beside it.
  mkdirSync(join(root, 'adapters'));
  writeFileSync(join(root, 'adapters/helper.js'), "export const said = (word) => () => new Response(word + ' from the helper');\n");
  writeFileSync(join(root, 'adapters/whisper.js'), "import { said } from './helper.js';\nexport const startStream = said('started');\n");
  // The environment: the harness's values, an overlay, its routing and a tool's settings.
  folder = join(root, 'environments/staging');
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(environmentsDir, 'dev-localhost', '.env'), join(folder, '.env'));
  writeFileSync(join(folder, 'sign-in.yaml'), yaml.dump(OVERLAY));
  writeFileSync(join(folder, 'routing.yaml'), yaml.dump({ routing: [{ operation: ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'], match: { provider: 'whisper' }, handler: '../../adapters/whisper.js' }] }));
  writeFileSync(join(folder, 'portal.yaml'), 'mock: false\n');
  // A subfolder of config, and what a release never carries.
  mkdirSync(join(folder, 'certificates'));
  writeFileSync(join(folder, 'certificates/ca.pem'), 'not a real certificate');
  writeFileSync(join(folder, '.env.local'), 'LOCAL=1\n');
  writeFileSync(join(folder, '.DS_Store'), '');
});

test("an environment's folder gives the release its routing, each adapter bundled, and its other config", () => {
  const out = join(root, 'release');
  const { status, stderr } = release(`--spec=${buildDir}`, `--out=${out}`, `--environment=${folder}`);
  assert.equal(status, 0, stderr);
  const config = join(out, 'staging/config');
  const routing = yaml.load(readFileSync(join(config, 'routing.yaml'), 'utf8'));
  assert.equal(routing.routing[0].handler, './adapters/whisper.js', 'it names the bundled adapter, beside it');
  assert.match(readFileSync(join(config, 'adapters/whisper.js'), 'utf8'), /from the helper/, 'with what it imports');
  assert.equal(readFileSync(join(config, 'portal.yaml'), 'utf8'), 'mock: false\n');
  assert.equal(readFileSync(join(config, 'certificates/ca.pem'), 'utf8'), 'not a real certificate', 'a subfolder too, at its path');
  for (const left of ['.env', '.env.local', '.DS_Store']) assert.equal(existsSync(join(config, left)), false, `not ${left}`);
  assert.equal(existsSync(join(config, 'sign-in.yaml')), false, 'nor its overlay');
  assert.equal(yaml.load(readFileSync(join(out, 'staging/.blueprint/manifest.yaml'), 'utf8')).config, 'config');
  assert.ok(!discover(join(out, 'staging')).some((file) => file.relativePath.startsWith('config/')), 'and its config is no contract');
});

test('routing the release refuses stops the release, which writes nothing', () => {
  const broken = join(root, 'environments/broken');
  mkdirSync(broken, { recursive: true });
  copyFileSync(join(folder, '.env'), join(broken, '.env'));
  writeFileSync(join(broken, 'routing.yaml'), yaml.dump({ routing: [{ domain: 'communication', api: 'transcriptz', to: 'https://x.example' }] }));
  const out = join(root, 'release-broken');
  const { status, stderr } = release(`--spec=${buildDir}`, `--out=${out}`, `--environment=${broken}`);
  assert.equal(status, 1);
  assert.match(stderr, /communication declares no API "transcriptz"/);
  assert.equal(existsSync(join(out, 'broken')), false);
});

test('given as files: --routing and --config', () => {
  const out = join(root, 'release-files');
  const { status, stderr } = release(`--spec=${buildDir}`, `--out=${out}`, `--env-variables=${join(folder, '.env')}`,
    `--routing=${join(folder, 'routing.yaml')}`, `--config=${join(folder, 'portal.yaml')}`);
  assert.equal(status, 0, stderr);
  assert.ok(existsSync(join(out, 'staging/config/adapters/whisper.js')), 'named after the folder of its plain .env');
  assert.ok(existsSync(join(out, 'staging/config/portal.yaml')));
});
