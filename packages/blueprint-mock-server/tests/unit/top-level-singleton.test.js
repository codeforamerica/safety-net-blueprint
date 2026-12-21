/**
 * A top-level singleton, one object an API has at a path with no id, such as
 * GET /environment (docs/conventions/resources.yaml): the mock holds no record
 * that is it, so unless it has a handler for the operation, a stub stands in,
 * or it's a 501 saying so. Never an empty list, which isn't its shape.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { createMockServer } from '../../src/server.js';
import { createMemoryStore } from '../../src/stores/memory-store.js';

const contracts = {
  artifactVersion: 2, manifest: { packages: [] },
  docs: [{
    path: '/x/domains/settings/settings-openapi.yaml',
    relativePath: 'domains/settings/settings-openapi.yaml',
    domain: 'settings',
    type: 'openapi',
    provenance: null,
    content: {
      openapi: '3.1.0',
      info: { title: 'Settings', version: '1', 'x-domain': 'settings' },
      servers: [{ url: 'http://localhost:1080/settings' }],
      paths: {
        '/office': {
          get: {
            operationId: 'getOffice',
            responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Office' } } } } },
          },
        },
      },
      components: { schemas: { Office: { type: 'object', properties: { name: { type: 'string' } } } } },
    },
  }],
};

let mock;
beforeEach(async () => {
  const log = console.log; console.log = () => {};
  try { mock = await createMockServer({ contracts, store: createMemoryStore(), seed: false }); } finally { console.log = log; }
});

const send = async (method, path, payload) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method, headers: { 'content-type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

test('a top-level singleton with no handler is a 501 naming how to answer it, not a list', async () => {
  const { status, body } = await send('GET', '/settings/office');
  assert.equal(status, 501);
  assert.equal(body.code, 'NOT_IMPLEMENTED');
  assert.match(body.message, /one object the API has.* Register an HTTP stub for it/);
});

test('a stub answers a top-level singleton', async () => {
  await send('POST', '/mock/stubs/http', { match: { method: 'GET', url: '/settings/office' }, response: { status: 200, body: { name: 'Main' } } });
  assert.deepEqual(await send('GET', '/settings/office'), { status: 200, body: { name: 'Main' } });
});
