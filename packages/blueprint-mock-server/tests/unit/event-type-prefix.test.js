/**
 * The events the mock makes up for a record's create, update and delete carry
 * the build's event type prefix, which the build's manifest gives as
 * `events.typePrefix`, as every other event type in the built contracts does.
 * Against the harness's contracts, with a prefix in their manifest.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createMockServer } from '../../src/server.js';
import { createInstance, loadContracts } from '../../src/instance.js';
import { createMemoryStore } from '../../src/stores/memory-store.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const harness = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
const APPLICATION = '11111111-1111-4111-8111-111111111111';
const ROSA = '11111111-1111-4111-8111-100000000001';
const ROSA_INCOME = '11111111-1111-4111-8111-200000000001';

const withPrefix = (typePrefix) => ({ ...harness, manifest: { ...harness.manifest, events: { typePrefix } } });

let mock;
const start = async (contracts) => {
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  try { mock = await createMockServer({ contracts, seed: true }); } finally { console.log = log; console.warn = warn; }
};
beforeEach(() => start(withPrefix('xx.')));

const send = async (method, path, body) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method,
    headers: { 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const events = async () => (await send('GET', '/platform/events?limit=200')).body.items;

test('a create sends its created event with the prefix', async () => {
  const { status, body } = await send('POST', '/intake/applications', { programsAppliedFor: ['snap'], channel: 'online' });
  assert.strictEqual(status, 201, JSON.stringify(body));
  assert.ok((await events()).some((e) => e.type === 'xx.intake.application.created' && e.subject === body.id));
});

test('an update sends its updated event with the prefix', async () => {
  const { status, body } = await send('PATCH', `/intake/applications/${APPLICATION}`, { channel: 'mail' });
  assert.strictEqual(status, 200, JSON.stringify(body));
  assert.ok((await events()).some((e) => e.type === 'xx.intake.application.updated' && e.subject === APPLICATION));
});

test('a delete, and each delete its cascade makes, sends a deleted event with the prefix', async () => {
  assert.strictEqual((await send('DELETE', `/intake/applications/${APPLICATION}/members/${ROSA}`)).status, 204);
  const sent = await events();
  assert.ok(sent.some((e) => e.type === 'xx.intake.application_member.deleted' && e.subject === ROSA));
  assert.ok(sent.some((e) => e.type === 'xx.intake.application_income.deleted' && e.subject === ROSA_INCOME));
  assert.ok(!sent.some((e) => e.type.startsWith('intake.')), 'no event without the prefix');
});

test('a build with no prefix sends its events without one', async () => {
  await start(harness);
  const { body } = await send('POST', '/intake/applications', { programsAppliedFor: ['snap'], channel: 'online' });
  assert.ok((await events()).some((e) => e.type === 'intake.application.created' && e.subject === body.id));
});

test('builds that name their events differently are refused together', () => {
  const instance = createInstance({ store: createMemoryStore() });
  loadContracts(instance, { docs: [], manifest: { events: { typePrefix: 'xx.' }, packages: [] } });
  assert.throws(
    () => loadContracts(instance, { docs: [], manifest: { packages: [] } }),
    /built with event type prefix "", and contracts already loaded with "xx\."/,
  );
});
