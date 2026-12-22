import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityOf, logRequest, clearActivity, logError, logFired, causeText, loggedFetch } from '../../src/try-it/activity.js';

const stored = new Map();
globalThis.sessionStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) };
const where = { scope: 'file:///site/mock/' };

test('the requests Try it sent are kept for the tab, in order, until cleared', () => {
  assert.deepEqual(activityOf(where), { requests: [], errors: [], fired: [], played: [], clearedAt: null });
  logRequest(where, { time: '2026-11-22T10:00:00Z', method: 'POST', path: '/intake/applications', status: 201, ok: true, eventIds: ['e1'] });
  logRequest(where, { time: '2026-11-22T10:00:01Z', method: 'GET', path: '/intake/applications', status: 200, ok: true });
  assert.deepEqual(activityOf(where).requests.map((r) => r.method), ['POST', 'GET']);
  clearActivity(where);
  const cleared = activityOf(where);
  assert.deepEqual(cleared.requests, []);
  assert.ok(cleared.clearedAt, 'events from before the clear are hidden');
  assert.deepEqual(activityOf({ scope: 'file:///other/mock/' }).requests, [], 'another explorer keeps its own');
});

test('the errors the page\'s components reported are kept beside them, until cleared', () => {
  const page = { scope: 'file:///site/mock/', log: 'playground' };
  logError(page, { time: '2026-11-22T10:00:02Z', message: 'Couldn\'t load the transcription settings.', cause: 'Failed to fetch' });
  assert.deepEqual(activityOf(page).errors.map((e) => e.message), ['Couldn\'t load the transcription settings.']);
  clearActivity(page);
  assert.deepEqual(activityOf(page).errors, []);
});

test('the events the page\'s components fired are kept beside them, until cleared', () => {
  const page = { scope: 'file:///site/mock/', log: 'components' };
  logFired(page, { time: '2026-11-22T10:00:03Z', component: 'transcription-controls', type: 'transcription-started', detail: '{"transcriptId":"t1"}' });
  assert.deepEqual(activityOf(page).fired.map((f) => [f.component, f.type]), [['transcription-controls', 'transcription-started']]);
  clearActivity(page);
  assert.deepEqual(activityOf(page).fired, []);
});

test('what went wrong, in words: an Error and what caused it, or anything else as JSON', () => {
  assert.equal(causeText(new Error('422 Consent is required', { cause: { code: 'UNPROCESSABLE' } })),
    '422 Consent is required\n{\n  "code": "UNPROCESSABLE"\n}');
  assert.equal(causeText(new TypeError('Failed to fetch')), 'Failed to fetch');
});

test('a request it doesn\'t log is logged after all when it fails', async () => {
  const page = { scope: 'file:///site/mock/', log: 'reads' };
  const fetch = loggedFetch(async (request) => (request.url.endsWith('/gone') ? new Response('{"code":"NOT_FOUND"}', { status: 404 }) : new Response('{}')),
    page, { logs: (request) => request.method !== 'GET' });
  await fetch(new Request('http://mock.invalid/x/here'));
  await fetch(new Request('http://mock.invalid/x/gone'));
  assert.deepEqual(activityOf(page).requests.map((r) => [r.path, r.status]), [['/x/gone', 404]]);
});
