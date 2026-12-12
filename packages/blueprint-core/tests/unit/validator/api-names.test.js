/**
 * A domain's documents are its own API. One deployed apart from the rest declares
 * an API of its own within its domain, `info.x-api`, named as a domain is.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { validate } from '../../../src/validate.js';

const api = (xApi) => toDoc({
  path: '/set/domains/communication/sessions-openapi.yaml',
  relativePath: 'domains/communication/sessions-openapi.yaml',
  type: 'openapi',
  content: { openapi: '3.1.0', info: { title: 'Sessions', version: '1.0.0', 'x-domain': 'communication', ...(xApi === undefined ? {} : { 'x-api': xApi }) }, paths: {} },
});

const messages = (doc) => validate([doc]).results.flatMap((r) => r.errors)
  .filter((e) => e.rule === 'invalid-api-name' || (e.rule === 'extension-shape' && /^x-api /.test(e.message))).map((e) => e.message);

test('an API named in lower case with dashes, or none, passes', () => {
  assert.deepEqual(messages(api('transcription-sessions')), []);
  assert.deepEqual(messages(api(undefined)), []);
});

test('any other x-api is refused, against its definition', () => {
  assert.deepEqual(messages(api('TranscriptionSessions')), [
    'x-api at /info/x-api: must match pattern "^[a-z0-9]+(-[a-z0-9]+)*$" (against extensions.yaml#/$defs/x-api)',
  ]);
});

test('only an OpenAPI or AsyncAPI document belongs to an API', () => {
  const machine = toDoc({
    path: '/set/domains/communication/communication-state-machine.yaml',
    relativePath: 'domains/communication/communication-state-machine.yaml',
    type: 'state-machine',
    content: { domain: 'communication', info: { 'x-api': 'sessions' } },
  });
  assert.deepEqual(validate([machine]).results.flatMap((r) => r.errors).filter((e) => e.rule === 'invalid-api-name').map((e) => e.message), [
    'Only an OpenAPI or AsyncAPI document belongs to an API; a state-machine document declares no `info.x-api`.',
  ]);
});
