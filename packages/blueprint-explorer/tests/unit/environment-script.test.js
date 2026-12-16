/**
 * A site's environments, bundled by the build: config.yaml lists each one, and
 * with type mock, names a routing file, which names a module; the build checks
 * it against the contracts and bundles both into site-routing.js, which sets
 * BlueprintExplorer.environments with the module in place of its path.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { bundleSiteRouting } from '../../src/lib/site-routing.js';
import { buildDir, environmentsDir } from '@codeforamerica/blueprint-harness/paths.js';

const specDir = buildDir;

/** A site folder with config.yaml, an env file, a routing file and a module. */
function site(routing, { type = 'mock' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'site-routing-'));
  copyFileSync(join(environmentsDir, 'dev-browser.env'), join(dir, 'dev-browser.env'));
  writeFileSync(join(dir, 'config.yaml'), [
    'environments:',
    '  - name: dev-browser',
    '    env: dev-browser.env',
    type === 'mock' ? '    routing: { type: mock, file: routing.yaml }' : '    routing: { type: env }',
    '',
  ].join('\n'));
  writeFileSync(join(dir, 'routing.yaml'), routing);
  writeFileSync(join(dir, 'whisper.js'), `
    const said = (word) => () => new Response(word);
    export const startStream = said('started');
    export const stopStream = said('stopped');
  `);
  return dir;
}

/** The environments site-routing.js sets, run as a page would. */
function bundledEnvironments(dir) {
  const page = { globalThis: {}, Response: class { constructor(body) { this.body = body; } } };
  page.globalThis = page;
  vm.runInNewContext(readFileSync(join(dir, 'site-routing.js'), 'utf8'), page);
  return page.BlueprintExplorer.environments;
}

test('an environment\'s routing file and its module are bundled into one script', async () => {
  const dir = site('routing:\n  - operation: [startStream, pauseStream, stopStream, requestCredentials]\n    match: { provider: whisper }\n    handler: ./whisper.js\n');
  await bundleSiteRouting({ configDir: dir, outDir: dir, specDir });
  const [mock] = bundledEnvironments(dir);
  assert.equal(mock.name, 'dev-browser');
  assert.equal(mock.routing.type, 'mock');
  const [added] = mock.routing.entries;
  assert.equal(JSON.stringify(added.match), JSON.stringify({ provider: 'whisper' }));
  assert.equal(added.handler.startStream().body, 'started');
});

test('an environment with type env has no routing of its own: the page sends calls to its addresses', async () => {
  const dir = site('', { type: 'env' });
  await bundleSiteRouting({ configDir: dir, outDir: dir, specDir });
  const [environment] = bundledEnvironments(dir);
  assert.equal(JSON.stringify(environment.routing), JSON.stringify({ type: 'env', entries: [] }));
});

test('routing the contracts refuse fails the build, naming each problem', async () => {
  const dir = site('routing:\n  - domain: communication\n    api: transcriptz\n    to: https://x.example\n  - operation: [startStream, pauseStream, stopStream, requestCredentials]\n    match: { provider: whisper }\n    handler: ./missing.js\n');
  await assert.rejects(bundleSiteRouting({ configDir: dir, outDir: dir, specDir }),
    (error) => /communication declares no API "transcriptz"/.test(error.message) && /handler \.\/missing\.js, which doesn't exist/.test(error.message));
  assert.equal(existsSync(join(dir, 'site-routing.js')), false);
});
