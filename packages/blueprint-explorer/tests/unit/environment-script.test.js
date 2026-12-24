/**
 * An environment of a portal (lib/environment-script.js), from its release:
 * its routing, with the module it names bundled, after checking it against
 * the release; its portal settings; its contracts as released; and the list
 * of environments every page loads. Run here as a page runs them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { discover, load } from '@codeforamerica/blueprint-core';
import { createMockServer } from '@codeforamerica/blueprint-mock-server/server';
import { routingScript, contractsScript, environmentsList } from '../../src/lib/environment-script.js';
import { buildDir, releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

const built = discover(buildDir).map(load);

/** A release's config folder with a routing file and the module it names; returns the routing file. */
function routingFile(routing) {
  const dir = mkdtempSync(join(tmpdir(), 'environment-script-'));
  writeFileSync(join(dir, 'routing.yaml'), routing);
  writeFileSync(join(dir, 'whisper.js'), `
    const said = (word) => () => new Response(word);
    export const startStream = said('started');
    export const stopStream = said('stopped');
  `);
  return join(dir, 'routing.yaml');
}

/** What scripts define, run in order as a page runs them. */
function run(...scripts) {
  const page = { Response: class { constructor(body) { this.body = body; } } };
  page.globalThis = page;
  for (const script of scripts) vm.runInNewContext(script, page);
  return page.BlueprintExplorer;
}

const WHISPER = 'routing:\n  - operation: [startStream, pauseStream, stopStream, requestCredentials]\n    match: { provider: whisper }\n    handler: ./whisper.js\n';

test("an environment's routing file and its module are bundled, with its sign-in client", async () => {
  const script = await routingScript({ name: 'dev-browser', docs: built, routing: routingFile(WHISPER), settings: { oauth: { client_id: 'portal' } } });
  const environment = run(script).loaded['dev-browser'];
  assert.equal(environment.routing.type, 'mock');
  const [added] = environment.routing.entries;
  assert.equal(JSON.stringify(added.match), JSON.stringify({ provider: 'whisper' }));
  assert.equal(added.handler.startStream().body, 'started');
  assert.deepEqual(JSON.parse(JSON.stringify(environment.oauth)), { client_id: 'portal' });
});

test('with its contracts as released, it defines what the mock boots from, with a version of its own', async () => {
  const routing = await routingScript({ name: 'dev-localhost', docs: built, routing: routingFile(WHISPER), settings: {} });
  const released = discover(releaseDir).map(load);
  const environment = run(routing, contractsScript({ name: 'dev-localhost', docs: released })).loaded['dev-localhost'];
  assert.equal(environment.routing.entries.length, 1, 'its routing stays');
  assert.equal(environment.contracts.artifactVersion, 2);
  assert.match(environment.version, /^dev-localhost:[0-9a-f]{16}$/);
  const mock = await createMockServer({ contracts: environment.contracts });
  assert.ok(mock.routes.size > 0, 'the mock serves routes from it');
});

test("mock: false, in its portal settings, sends its calls to its addresses, with no routing of its own", async () => {
  const environment = run(await routingScript({ name: 'dev-localhost', docs: built, routing: null, settings: { mock: false } })).loaded['dev-localhost'];
  assert.equal(JSON.stringify(environment.routing), JSON.stringify({ type: 'env', entries: [] }));
});

test("contracts alone, with no routing script before them, run the mock and sign in as no client", () => {
  const environment = run(contractsScript({ name: 'staging', docs: discover(releaseDir).map(load) })).loaded.staging;
  assert.equal(JSON.stringify(environment.routing), JSON.stringify({ type: 'mock', entries: [] }));
  assert.equal(environment.oauth, null);
});

test('routing the release refuses fails the portal, naming each problem', async () => {
  const routing = routingFile('routing:\n  - domain: transcription\n    api: transcriptz\n    to: https://x.example\n  - operation: [startStream, pauseStream, stopStream, requestCredentials]\n    match: { provider: whisper }\n    handler: ./missing.js\n');
  await assert.rejects(routingScript({ name: 'dev-browser', docs: built, routing, settings: {} }),
    (error) => /transcription declares no API "transcriptz"/.test(error.message) && /handler \.\/missing\.js, which doesn't exist/.test(error.message));
});

test('the list every page loads names the environments, the first the default', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(run(environmentsList([{ name: 'dev-browser' }, { name: 'dev-localhost', settings: {} }])).environments)), [{ name: 'dev-browser' }, { name: 'dev-localhost' }]);
});

test('an environment\'s notice is in the list, its text as HTML, an info by default', () => {
  const listed = run(environmentsList([
    { name: 'dev-browser', settings: { notice: { type: 'warning', label: 'Sandbox', text: 'Fictional *data* only.' } } },
    { name: 'staging', settings: { notice: { text: 'Shared with testers.' } } },
  ])).environments;
  assert.deepEqual(JSON.parse(JSON.stringify(listed)), [
    { name: 'dev-browser', notice: { type: 'warning', label: 'Sandbox', html: 'Fictional <em>data</em> only.' } },
    { name: 'staging', notice: { type: 'info', label: null, html: 'Shared with testers.' } },
  ]);
});
