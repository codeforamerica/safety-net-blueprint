/**
 * The events the mock sends carry the set's CloudEvents `source`: its
 * `events.source`, which the build's manifest gives, followed by the context
 * sending them. Event types are never prefixed.
 * Against the harness's contracts, with a source in their manifest.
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

const withSource = (source) => ({ ...harness, manifest: { ...harness.manifest, events: { source } } });

let mock;
const start = async (contracts) => {
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  try { mock = await createMockServer({ contracts, seed: true }); } finally { console.log = log; console.warn = warn; }
};
beforeEach(() => start(withSource('https://dss.example.gov/')));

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

test('a create sends its created event from the set source, with its type as the contracts name it', async () => {
  const { status, body } = await send('POST', '/intake/applications', { programsAppliedFor: ['snap'], channel: 'online' });
  assert.strictEqual(status, 201, JSON.stringify(body));
  const created = (await events()).find((e) => e.type === 'intake.application.created' && e.subject === body.id);
  assert.ok(created, 'created event sent');
  assert.strictEqual(created.source, 'https://dss.example.gov/intake');
});

test('an update and a delete are sent from the set source too', async () => {
  assert.strictEqual((await send('PATCH', `/intake/applications/${APPLICATION}`, { channel: 'mail' })).status, 200);
  assert.strictEqual((await send('DELETE', `/intake/applications/${APPLICATION}/members/${ROSA}`)).status, 204);
  const sent = await events();
  assert.strictEqual(sent.find((e) => e.type === 'intake.application.updated' && e.subject === APPLICATION)?.source, 'https://dss.example.gov/intake');
  assert.strictEqual(sent.find((e) => e.type === 'intake.application_member.deleted' && e.subject === ROSA)?.source, 'https://dss.example.gov/intake');
});

test('a build with no source sends events from their context alone', async () => {
  await start(harness);
  const { body } = await send('POST', '/intake/applications', { programsAppliedFor: ['snap'], channel: 'online' });
  assert.strictEqual((await events()).find((e) => e.type === 'intake.application.created' && e.subject === body.id)?.source, '/intake');
});

test('builds whose events are from different places are refused together', () => {
  const instance = createInstance({ store: createMemoryStore() });
  loadContracts(instance, { docs: [], manifest: { events: { source: 'https://dss.example.gov/' }, packages: [] } });
  assert.throws(
    () => loadContracts(instance, { docs: [], manifest: { packages: [] } }),
    /built with events from "", and contracts already loaded with events from "https:\/\/dss\.example\.gov\/"/,
  );
});
