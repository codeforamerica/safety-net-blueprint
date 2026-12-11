/**
 * A resource name is unique only within a domain, so what names a record is
 * found by domain and name: two domains here each have a Note, and beta's
 * comments name both — beta's own through noteId, alpha's through
 * alphaNoteId, whose relationship says `domain: alpha`.
 *
 *   - the write check finds each id in its own domain's notes
 *   - a link goes to the note in the domain its relationship names
 *   - an event about alpha's note reaches the comments that name alpha's
 *     note, not those that name beta's
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { extract } from '@codeforamerica/blueprint-core';
import { createMockServer } from '../../src/server.js';
import { createMemoryStore } from '../../src/stores/memory-store.js';
import { apiSpecsFromDocs } from '../../src/spec-loader.js';
import { referencesByTarget, targetKey } from '../../src/references.js';
import { registerEventSubscriptions } from '../../src/event-subscription.js';
import { createInstance } from '../../src/instance.js';

const ok = (schema, status = 200) => ({ [status]: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } } });
const body = (schema) => ({ content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } });
const id = (name) => ({ name, in: 'path', required: true, schema: { type: 'string' } });
const NOTE = { type: 'object', properties: { id: { type: 'string', format: 'uuid', readOnly: true }, text: { type: 'string' } } };

const notesApi = (domain) => ({
  openapi: '3.1.0',
  info: { title: `${domain} notes`, version: '1.0.0', 'x-domain': domain },
  servers: [{ url: `http://localhost:1080/${domain}` }],
  paths: {
    '/notes': { post: { operationId: `create${domain}Note`, requestBody: body('Note'), responses: ok('Note', 201) } },
    '/notes/{noteId}': {
      parameters: [id('noteId')],
      get: { operationId: `get${domain}Note`, responses: ok('Note') },
      delete: { operationId: `delete${domain}Note`, responses: { 204: { description: 'Deleted' } } },
    },
  },
  components: { schemas: { Note: NOTE } },
});

const beta = notesApi('beta');
beta.paths['/comments'] = { post: { operationId: 'createComment', requestBody: body('Comment'), responses: ok('Comment', 201) } };
beta.paths['/comments/{commentId}'] = { parameters: [id('commentId')], get: { operationId: 'getComment', responses: ok('Comment') } };
beta.components.schemas.Comment = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid', readOnly: true },
    status: { type: 'string', readOnly: true },
    noteId: { type: 'string', format: 'uuid', 'x-relationship': { resource: 'Note' } },
    alphaNoteId: { type: 'string', format: 'uuid', 'x-relationship': { resource: 'Note', domain: 'alpha', style: 'links-only' } },
  },
};

const docOf = (domain, content) => ({
  path: `/x/domains/${domain}/${domain}-openapi.yaml`, relativePath: `domains/${domain}/${domain}-openapi.yaml`,
  domain, type: 'openapi', provenance: null, content,
});
// Alpha first: a lookup by name alone found alpha's Note for beta's noteId.
const contracts = { artifactVersion: 2, manifest: { packages: [] }, docs: [docOf('alpha', notesApi('alpha')), docOf('beta', beta)] };

let mock;
beforeEach(async () => {
  const log = console.log; console.log = () => {};
  try { mock = await createMockServer({ contracts, store: createMemoryStore(), seed: false }); } finally { console.log = log; }
});

const send = async (method, path, sent) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-caller-id': 'tester' },
    body: sent === undefined ? undefined : JSON.stringify(sent),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

test('each id is checked against the notes of the domain its relationship names', async () => {
  const alphaNote = (await send('POST', '/alpha/notes', { text: 'alpha' })).body;
  const betaNote = (await send('POST', '/beta/notes', { text: 'beta' })).body;

  const { status, body: comment } = await send('POST', '/beta/comments', { noteId: betaNote.id, alphaNoteId: alphaNote.id });
  assert.strictEqual(status, 201, JSON.stringify(comment));

  const swapped = await send('POST', '/beta/comments', { noteId: alphaNote.id });
  assert.strictEqual(swapped.status, 422, 'noteId is beta\'s Note, and alpha\'s note isn\'t one');
});

test('a link goes to the note in the domain its relationship names', async () => {
  const alphaNote = (await send('POST', '/alpha/notes', { text: 'alpha' })).body;
  const { body: comment } = await send('POST', '/beta/comments', { alphaNoteId: alphaNote.id });
  assert.strictEqual((await send('GET', `/beta/comments/${comment.id}`)).body.links.alphaNote, `/alpha/notes/${alphaNote.id}`);
});

test('a note that a comment names refuses its delete, in its own domain only', async () => {
  const alphaNote = (await send('POST', '/alpha/notes', { text: 'alpha' })).body;
  const betaNote = (await send('POST', '/beta/notes', { text: 'beta' })).body;
  await send('POST', '/beta/comments', { noteId: betaNote.id });
  assert.strictEqual((await send('DELETE', `/beta/notes/${betaNote.id}`)).status, 409);
  assert.strictEqual((await send('DELETE', `/alpha/notes/${alphaNote.id}`)).status, 204);
});

test('the index of what names a resource is by domain and name', () => {
  const apiSpecs = apiSpecsFromDocs(extract(contracts, 'docs'));
  const references = referencesByTarget(apiSpecs);
  assert.deepStrictEqual(references.get(targetKey('alpha', 'Note')).map((r) => r.path), [['alphaNoteId']]);
  assert.deepStrictEqual(references.get(targetKey('beta', 'Note')).map((r) => r.path), [['noteId']]);
});

test('an event about alpha\'s note reaches the comments that name alpha\'s note', async () => {
  const store = createMemoryStore();
  const instance = createInstance({ store });
  const apiSpecs = apiSpecsFromDocs(extract(contracts, 'docs'));
  const comment = apiSpecs.find((api) => api.domain === 'beta').doc.model().resources.find((r) => r.name === 'Comment');
  const machine = { object: 'Comment', on: [{ type: 'alpha.note.archived', transition: { from: 'open', to: 'closed' } }] };
  registerEventSubscriptions([{ domain: 'beta', machine, resource: comment, stateMachine: { domain: 'beta', context: null, rules: [], guards: [] } }], [], apiSpecs, instance);

  store.insertResource('beta/comments', { id: 'c1', status: 'open', alphaNoteId: 'n1', noteId: 'n2' });
  instance.bus.emit('domain-event', {
    specversion: '1.0', id: 'e1', type: 'alpha.note.archived', source: '/alpha', subject: 'n1', time: new Date().toISOString(),
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.strictEqual(store.findById('beta/comments', 'c1').status, 'closed');
});
