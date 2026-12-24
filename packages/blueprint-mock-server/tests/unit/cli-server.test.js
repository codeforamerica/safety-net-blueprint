/**
 * The Node server is the same server a page builds.
 *
 * Every other test builds the mock through `createMockServer`, so a server
 * started from the command line was never exercised: it wired its routes up
 * separately, left out the step calls a composition's patch makes its changes
 * through, and answered 500 to every patch that should have saved. Both now
 * assemble the server in one place (src/assemble-server.js); this starts it
 * the way `blueprint-mock` does and sends the request that failed.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const contracts = contractsArtifact;
const APPLICATION = '11111111-1111-4111-8111-111111111111';
const INCOME = '11111111-1111-4111-8111-200000000003';

/** A port nothing is listening on. */
const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

let base;
let stopServer;
before(async () => {
  const port = await freePort();
  // Read when the module loads, so set before it's imported.
  process.env.MOCK_SERVER_PORT = String(port);
  base = `http://localhost:${port}`;
  const log = console.log; const warn = console.warn;
  console.log = () => {}; console.warn = () => {};
  try {
    const cli = await import('../../cli/server.js');
    stopServer = cli.stopServer;
    await cli.startMockServer([contracts], null, 'memory');
  } finally {
    console.log = log; console.warn = warn;
  }
});

after(async () => {
  const log = console.log; console.log = () => {};
  try { await stopServer(false); } finally { console.log = log; }
});

test('a patch to an editable composition saves on the server started from the command line', async () => {
  const response = await fetch(`${base}/intake/applications/${APPLICATION}/details`, {
    method: 'PATCH',
    headers: {
      'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker',
      'content-type': 'application/json-patch+json', 'idempotency-key': 'k1',
    },
    body: JSON.stringify([
      { op: 'test', path: `/incomes/${INCOME}/amount`, value: 400 },
      { op: 'replace', path: `/incomes/${INCOME}/amount`, value: 410 },
    ]),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.incomes[INCOME].amount, 410);
});

test('reseed reloads the mock data startup loaded, without --seed', async () => {
  // Startup loads a release's own mock data; reseed keyed off --seed, so a
  // server started without it emptied every collection instead.
  const reseed = await fetch(`${base}/mock/reseed`, { method: 'POST' });
  assert.equal(reseed.status, 204);
  const response = await fetch(`${base}/intake/applications/${APPLICATION}`, {
    headers: { 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker' },
  });
  assert.equal(response.status, 200, await response.text());
});

test('--detach logs beside a --spec file, not inside its name', async () => {
  const { detachLogFile } = await import('../../cli/server.js');
  const { dirname, join } = await import('node:path');
  assert.equal(detachLogFile([`--spec=${contracts}`]), join(dirname(contracts), 'mock-server.log'));
  assert.equal(detachLogFile([`--spec=${dirname(contracts)}`]), join(dirname(contracts), 'mock-server.log'));
  assert.equal(detachLogFile([`--spec=${contracts}`, '--log=/tmp/x.log']), '/tmp/x.log');
});

test('--help and a bad argument print without the startup banner', async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../../cli/server.js', import.meta.url));
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.doesNotMatch(help.stdout, /Starting Mock API Server/);
  assert.doesNotMatch(help.stdout, /single spec file/);
  const bad = spawnSync(process.execPath, [cli, '--nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.stdout, /Starting Mock API Server/);
});

test('/test-utils exports the documented helpers and no EVENT_PREFIX', async () => {
  const utils = await import('../../src/test-utils.js');
  for (const name of ['setupServer', 'teardownServer', 'resetServer', 'createTestRunner', 'loadAllSpecs']) {
    assert.equal(typeof utils[name], 'function', name);
  }
  assert.equal('EVENT_PREFIX' in utils, false);
});

test('reseed puts config-managed entries back', async () => {
  const profile = '7a1e0c2d-0000-4000-8000-0000000000b1';
  const read = () => fetch(`${base}/transcription/profiles/${profile}`, {
    headers: { 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker' },
  });
  assert.equal((await read()).status, 200, 'seeded from the config at startup');
  assert.equal((await fetch(`${base}/mock/reseed`, { method: 'POST' })).status, 204);
  const response = await read();
  assert.equal(response.status, 200, await response.text());
});
