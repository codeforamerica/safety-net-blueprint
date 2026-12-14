/**
 * Recording needs consent: starting or resuming a transcript states that
 * everyone the state requires has consented (consentGiven), or it's refused.
 * The statement isn't kept on the transcript — it's writeOnly — and the
 * transcription session, which starts and resumes its transcript, passes it on.
 * Run against the harness's contracts.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createMockServer } from '../../src/server.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const contracts = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
// The framework's typed profile, which names no transcription service, so no model.
const TYPED = '7a1e0c2d-0000-4000-8000-0000000000b3';

let mock;
beforeEach(async () => {
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  try { mock = await createMockServer({ contracts, seed: true }); } finally { console.log = log; console.warn = warn; }
});

const send = async (method, path, body) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-caller-id': 'worker-1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const start = (more = {}) => send('POST', '/communication/transcripts', {
  profileId: TYPED, client: 'chat-app/0.1.0', startedAt: '2026-10-12T16:00:00Z', ...more,
});
const fields = (response) => response.body.details.map((d) => d.field);

test('a transcript started without consent is refused', async () => {
  const response = await start();
  assert.strictEqual(response.status, 422);
  assert.deepStrictEqual(fields(response), ['consentGiven']);
});

test("one started with consent records, and doesn't keep the statement", async () => {
  const { status, body } = await start({ consentGiven: true });
  assert.strictEqual(status, 201, JSON.stringify(body));
  assert.strictEqual(body.status, 'recording');
  const { body: read } = await send('GET', `/communication/transcripts/${body.id}`);
  assert.strictEqual(read.consentGiven, undefined);
});

test('resuming states consent again, every time', async () => {
  const { body: transcript } = await start({ consentGiven: true });
  await send('POST', `/communication/transcripts/${transcript.id}/pause`, { at: '2026-10-12T16:00:10Z' });
  const without = await send('POST', `/communication/transcripts/${transcript.id}/resume`, { at: '2026-10-12T16:00:20Z' });
  assert.strictEqual(without.status, 422);
  const withConsent = await send('POST', `/communication/transcripts/${transcript.id}/resume`, { at: '2026-10-12T16:00:20Z', consentGiven: true });
  assert.strictEqual(withConsent.status, 200, JSON.stringify(withConsent.body));
  assert.strictEqual(withConsent.body.status, 'recording');
});

test('a session starting a new transcript states consent, or is refused', async () => {
  const session = (more) => send('POST', '/communication/transcription-sessions', {
    profileId: TYPED, client: 'chat-app/0.1.0', startedAt: '2026-10-12T16:00:00Z', ...more,
  });
  assert.strictEqual((await session({})).status, 409);
  const accepted = await session({ consentGiven: true });
  assert.strictEqual(accepted.status, 201, JSON.stringify(accepted.body));
});
