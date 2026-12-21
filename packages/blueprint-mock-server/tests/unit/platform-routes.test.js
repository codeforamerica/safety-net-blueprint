/**
 * The platform routes, and the contract overrides.
 *
 * These exist so a browser gets the same control surface a Node process has —
 * stubs, event injection, reset, reseed (#448). The case worth having is the
 * drift one: an override is matched by `operationId`, and nothing fails loudly
 * if the contract stops declaring it, because a smaller contract set is
 * legitimate. So this asserts against the real set.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { createMemoryStore } from '../../src/stores/memory-store.js';
import { createInstance } from '../../src/instance.js';
import { registerPlatformRoutes, contractOverrides } from '../../src/platform-routes.js';
import { registerAllRoutes } from '../../src/route-generator.js';
import { overrideByOperationId, createDispatcher } from '../../src/http/route-table.js';
import { loadAllSpecs } from '../../src/spec-discovery.js';

const contractsArg = process.argv.find((a) => a.startsWith('--contracts='));
const contractsDir = contractsArg?.slice('--contracts='.length);

const quiet = async (fn) => {
  const { log, warn } = console;
  console.log = () => {}; console.warn = () => {};
  try { return await fn(); } finally { console.log = log; console.warn = warn; }
};

function platformTable(store) {
  const routes = new Map();
  registerPlatformRoutes(routes, {
    store,
    instance: createInstance({ store }),
    domains: ['intake'],
    readDocs: () => [],
    configs: [],
    policies: {},
    seeded: false,
  });
  return routes;
}

test('Platform routes', async (t) => {

  await t.test('registers the control surface a page needs', () => {
    const routes = platformTable(createMemoryStore());
    for (const key of [
      'GET /health',
      'POST /mock/stubs/events', 'GET /mock/stubs/events', 'DELETE /mock/stubs/events',
      'DELETE /mock/stubs/events/{id}',
      'POST /mock/stubs/http', 'GET /mock/stubs/http', 'DELETE /mock/stubs/http',
      'DELETE /mock/stubs/http/{id}',
      'POST /mock/reset', 'POST /mock/reseed',
    ]) {
      assert.ok(routes.has(key), `${key} should be registered`);
    }
  });

  await t.test('stubs can be registered, listed and cleared through the routes', async () => {
    const routes = platformTable(createMemoryStore());
    const fetch = createDispatcher(routes);
    const stub = { on: 'thing.happened', response: { type: 'test.other' } };

    const created = await fetch(new Request('http://x/mock/stubs/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(stub),
    }));
    assert.strictEqual(created.status, 201);

    const listed = await (await fetch(new Request('http://x/mock/stubs/events'))).json();
    assert.strictEqual(listed.total, 1, 'the stub is listed');

    assert.strictEqual((await fetch(new Request('http://x/mock/stubs/events', { method: 'DELETE' }))).status, 204);
    const empty = await (await fetch(new Request('http://x/mock/stubs/events'))).json();
    assert.strictEqual(empty.total, 0, 'cleared');
  });

  await t.test('reseed reads its documents from the injected supplier', async () => {
    // The point of taking a function: Node re-reads the directory, a page
    // returns the artifact's documents. Neither branches inside the handler.
    let calls = 0;
    const routes = new Map();
    const store = createMemoryStore();
    registerPlatformRoutes(routes, {
      store,
      instance: createInstance({ store }),
      readDocs: () => { calls += 1; return []; },
      seeded: true,
    });
    await quiet(() => createDispatcher(routes)(new Request('http://x/mock/reseed', { method: 'POST' })));
    assert.strictEqual(calls, 1, 'reseed asked the supplier for documents');
  });

  await t.test('every contract override still matches a declared operationId', async (tt) => {
    // The drift case. `overrideByOperationId` only warns when an override
    // matches nothing, because a contract set with no platform domain is
    // legitimate — so the real set is checked here instead.
    if (!contractsDir) {
      tt.skip('needs --contracts=<dir>');
      return;
    }
    const store = createMemoryStore();
    const instance = createInstance({ store });
    const routes = new Map();
    const specs = await quiet(() => loadAllSpecs({ specsDir: contractsDir }));
    await quiet(() => registerAllRoutes(routes, specs, 'http://x', [], [], { store, instance }));

    const overrides = contractOverrides({ store, instance });
    const { applied, unmatched } = overrideByOperationId(routes, overrides);

    assert.deepStrictEqual(unmatched, [],
      'every override must name an operationId the contract set declares');
    assert.strictEqual(applied.length, Object.keys(overrides).length);
  });

  await t.test('the overridden stream route answers as an event stream', async (tt) => {
    if (!contractsDir) {
      tt.skip('needs --contracts=<dir>');
      return;
    }
    const store = createMemoryStore();
    const instance = createInstance({ store });
    const routes = new Map();
    const specs = await quiet(() => loadAllSpecs({ specsDir: contractsDir }));
    await quiet(() => registerAllRoutes(routes, specs, 'http://x', [], [], { store, instance }));
    overrideByOperationId(routes, contractOverrides({ store, instance }));

    const controller = new AbortController();
    const response = await createDispatcher(routes)(
      new Request('http://x/platform/events/stream', { signal: controller.signal })
    );

    assert.strictEqual(response.headers.get('Content-Type'), 'text/event-stream',
      'the generated list handler would have returned JSON');
    controller.abort();
    await response.body?.cancel().catch(() => {});
  });
});

test('contractOverrides — registries are served from the contracts, by domain and type', async (t) => {
  const { contractOverrides } = await import('../../src/platform-routes.js');
  // Two domains each have a terms list.
  const registries = {
    platform: {
      policies: { 'snap-clock': { description: 'SNAP processing clock' }, 'chip-age': { description: 'CHIP age limit' } },
      sources: { a: { description: 'FNS-1104' } },
    },
    communication: { terms: { utterance: { description: 'One thing said' } } },
    intake: { terms: { utterance: { description: 'Something else' } } },
  };
  const handlers = contractOverrides({ store: {}, registries });
  const call = async (operationId, url, params = {}) => {
    const response = await handlers[operationId](new Request(`http://m${url}`), { params });
    return { status: response.status, body: await response.json() };
  };

  await t.test('lists every registry, with its domain and entry count, by domain and then type', async () => {
    const { body } = await call('listRegistryTypes', '/platform/registry');
    assert.deepStrictEqual(body.items, [
      { domain: 'communication', type: 'terms', total: 1 },
      { domain: 'intake', type: 'terms', total: 1 },
      { domain: 'platform', type: 'policies', total: 2 },
      { domain: 'platform', type: 'sources', total: 1 },
    ]);
  });

  await t.test('lists a registry\'s entries in id order, paged', async () => {
    const { body } = await call('listRegistryEntries', '/platform/registry/platform/policies?limit=1', { domain: 'platform', type: 'policies' });
    assert.deepStrictEqual(body.items, [{ id: 'chip-age', description: 'CHIP age limit' }]);
    assert.strictEqual(body.total, 2);
    assert.strictEqual(body.hasNext, true);
  });

  await t.test('two domains\' registries of one type are apart', async () => {
    const { body } = await call('getRegistryEntry', '/platform/registry/intake/terms/utterance', { domain: 'intake', type: 'terms', entryId: 'utterance' });
    assert.deepStrictEqual(body, { id: 'utterance', description: 'Something else' });
  });

  await t.test('q matches an id or a description', async () => {
    const { body } = await call('listRegistryEntries', '/platform/registry/platform/policies?q=processing', { domain: 'platform', type: 'policies' });
    assert.deepStrictEqual(body.items.map((e) => e.id), ['snap-clock']);
  });

  await t.test('returns one entry, with its id', async () => {
    const { body } = await call('getRegistryEntry', '/platform/registry/platform/sources/a', { domain: 'platform', type: 'sources', entryId: 'a' });
    assert.deepStrictEqual(body, { id: 'a', description: 'FNS-1104' });
  });

  await t.test('an unknown domain, type or entry is 404', async () => {
    assert.strictEqual((await call('listRegistryEntries', '/platform/registry/platform/nope', { domain: 'platform', type: 'nope' })).status, 404);
    assert.strictEqual((await call('listRegistryEntries', '/platform/registry/intake/policies', { domain: 'intake', type: 'policies' })).status, 404);
    assert.strictEqual((await call('getRegistryEntry', '/platform/registry/platform/sources/z', { domain: 'platform', type: 'sources', entryId: 'z' })).status, 404);
  });
});

test('an override finds its route by operationId, and none when two routes have it', () => {
  const route = (api, operationId) => ({ operationId, api, domain: null, mock: false, handler: () => new Response(api) });
  const mine = () => new Response('override');

  const one = new Map([['GET /intake/search', route('intake', 'searchIntake')], ['GET /workflow/search', route('workflow', 'searchWorkflow')]]);
  assert.deepStrictEqual(overrideByOperationId(one, { searchWorkflow: mine }), { applied: ['GET /workflow/search'], unmatched: [] });
  assert.strictEqual(one.get('GET /workflow/search').handler, mine);

  // Two documents declaring one id is a validation error; it overrides neither.
  const two = new Map([['GET /intake/search', route('intake', 'search')], ['GET /workflow/search', route('workflow', 'search')]]);
  assert.deepStrictEqual(overrideByOperationId(two, { search: mine }), { applied: [], unmatched: ['search'] });
});

test('the environment: its name from the release\'s manifest, and what it answers with its routing', async () => {
  const instance = createInstance({ store: createMemoryStore(), docs: [], manifest: { environment: 'dev-browser' } });
  instance.answered = { listTranscripts: {} };
  const response = await contractOverrides({ store: instance.store, instance }).getEnvironment(new Request('http://m/platform/environment'));
  assert.deepStrictEqual(await response.json(), { name: 'dev-browser', operations: { listTranscripts: {} } });

  // Contracts that weren't released for an environment have no name.
  const unreleased = createInstance({ store: createMemoryStore() });
  const answer = await contractOverrides({ store: unreleased.store, instance: unreleased }).getEnvironment(new Request('http://m/platform/environment'));
  assert.deepStrictEqual(await answer.json(), { operations: {} });
});
