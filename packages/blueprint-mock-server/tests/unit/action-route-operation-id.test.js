/**
 * A state machine action's route carries the operationId the API declares
 * for its path, so routing can name it, as an environment that sends every
 * API's operations to their address does. Run against the harness's release,
 * where eligibility's `complete` action is the API's `completeDetermination`.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { discover, load, generate } from '@codeforamerica/blueprint-core';
import { createMockServer } from '../../src/server.js';
import { releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

test("an action's route is routed by the operationId its API declares", async () => {
  const contracts = generate(discover(releaseDir).map(load), 'artifact');
  const called = [];
  const routing = [{ operation: ['completeDetermination'], handler: (request) => { called.push(`${request.method} ${new URL(request.url).pathname}`); return new Response(null, { status: 204 }); } }];
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  let mock;
  try { mock = await createMockServer({ contracts, seed: false, routing }); } finally { console.log = log; console.warn = warn; }
  await mock.fetch(new Request('http://localhost/eligibility/determinations/00000000-0000-4000-8000-000000000001/complete', { method: 'POST' }));
  assert.deepEqual(called, ['POST /eligibility/determinations/00000000-0000-4000-8000-000000000001/complete']);
});
