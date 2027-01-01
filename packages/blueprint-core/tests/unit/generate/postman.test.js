/**
 * Unit tests for the Postman collection builder.
 *
 * Requests are filled with the records a mock seeds from the same set, so
 * each id names a record the mock holds. The fixture is an API under a base
 * path with two resources whose schema names share a prefix — `Transcript`,
 * `TranscriptEntry`, `TranscriptionProfile` — which is what a name-guessing
 * match got wrong: every resource fell under the base path's one folder, and
 * the profile example was used for transcripts.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { discover, load, generate } from '../../../src/index.js';
import { ownFiles } from '../../helpers/own-files.js';

const json = (schema) => ({ content: { 'application/json': { schema } } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const list = (name) => ({
  allOf: [
    { type: 'object', properties: { total: { type: 'integer' } } },
    { type: 'object', properties: { items: { type: 'array', items: ref(name) } } },
  ],
});

const API = {
  openapi: '3.1.0',
  info: { title: 'Transcripts', version: '1.0.0', 'x-domain': 'communication' },
  servers: [{ url: 'http://localhost:1080/communication' }],
  paths: {
    '/transcripts': {
      get: { responses: { 200: json(ref('TranscriptList')) } },
      post: { responses: { 201: json(ref('Transcript')) } },
    },
    '/transcripts/{transcriptId}': {
      get: { responses: { 200: json(ref('Transcript')) } },
      delete: { responses: { 204: { description: 'gone' } } },
    },
    '/transcripts/{transcriptId}/entries': {
      get: { responses: { 200: json(ref('TranscriptEntryList')) } },
    },
    '/transcripts/{transcriptId}/entries/{entryId}': {
      get: { responses: { 200: json(ref('TranscriptEntry')) } },
    },
    '/profiles': {
      get: { responses: { 200: json(ref('TranscriptionProfileList')) } },
    },
    '/profiles/{profileId}': {
      get: { responses: { 200: json(ref('TranscriptionProfile')) } },
      delete: { responses: { 204: { description: 'gone' } } },
    },
  },
  components: {
    schemas: {
      Transcript: { type: 'object', properties: { id: { type: 'string' }, profileId: { type: 'string' } } },
      TranscriptList: list('Transcript'),
      TranscriptEntry: { type: 'object', properties: { id: { type: 'string' }, transcriptId: { type: 'string' } } },
      TranscriptEntryList: list('TranscriptEntry'),
      TranscriptionProfile: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } } },
      TranscriptionProfileList: list('TranscriptionProfile'),
    },
  },
};

const FILES = {
  'communication-transcripts-openapi.yaml': API,
  'communication-transcripts-mock-data.yaml': {
    domain: 'communication',
    TranscriptExample1: { id: 't1', profileId: 'p1' },
    TranscriptEntryExample1: { id: 'e1', transcriptId: 't1' },
  },
  'communication-transcripts-config.yaml': {
    version: '1.0',
    domain: 'communication',
    profiles: { resource: 'TranscriptionProfile', entries: [{ id: 'p1', name: 'english' }] },
  },
};

describe('generate(docs, "postman")', () => {
  let dir;
  let folders;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'postman-'));
    for (const [name, content] of Object.entries(FILES)) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, name), yaml.dump(content));
    }
    const collection = generate(ownFiles(dir).map(load), 'postman', { baseUrl: 'http://example.test' });
    assert.deepEqual(collection.item.map((folder) => folder.name), ['communication'], 'one folder per context');
    folders = Object.fromEntries(collection.item[0].item.map((folder) => [folder.name, folder.item]));
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const urls = (requests, method) => requests
    .filter((r) => r.request.method === method)
    .map((r) => r.request.url.raw.replace('{{baseUrl}}', ''));

  test('a resource under a base path gets its own folder', () => {
    // Not one folder named after the base path every endpoint shares.
    assert.deepEqual(Object.keys(folders).sort(), ['Profiles', 'Transcripts']);
  });

  test("each resource's requests use its own schema's records", () => {
    assert.ok(urls(folders.Transcripts, 'GET').includes('/communication/transcripts/t1'));
    assert.ok(urls(folders.Profiles, 'GET').includes('/communication/profiles/p1'));
    assert.ok(!urls(folders.Transcripts, 'GET').some((url) => url.includes('p1')),
      'a profile must not be used for a transcript');
  });

  test('a nested record is addressed under the parent it belongs to', () => {
    const gets = urls(folders.Transcripts, 'GET');
    assert.ok(gets.includes('/communication/transcripts/t1/entries/e1'));
    assert.ok(!gets.includes('/communication/transcripts/e1/entries'),
      'a sub-collection list is not a get-by-id');

    const entriesList = folders.Transcripts.find((r) => r.request.url.raw.endsWith('/t1/entries'));
    assert.match(entriesList.name, /^List/);
  });

  test('a create body is a seeded record, in the shape the API takes', () => {
    // A seed is stored under the key, as a client sends it — not with the
    // related record expanded inline, as a read returns it.
    const create = folders.Transcripts.find((r) => r.request.method === 'POST');
    assert.deepEqual(JSON.parse(create.request.body.raw), { profileId: 'p1' });
  });

  test('a config catalog entry is not deleted', () => {
    // The mock refuses: config-managed records answer 409.
    assert.deepEqual(urls(folders.Profiles, 'DELETE'), []);
    assert.deepEqual(urls(folders.Transcripts, 'DELETE'), ['/communication/transcripts/t1']);
  });
});

describe('generate(docs, "postman") — two contexts with one resource name', () => {
  const api = (context) => ({
    openapi: '3.1.0',
    info: { title: `${context} API`, version: '1.0.0', 'x-domain': context },
    servers: [{ url: `http://localhost:1080/${context}` }],
    paths: {
      '/applications/{applicationId}': { get: { responses: { 200: json(ref('Application')) } } },
      '/applications/{applicationId}/submit': { post: { responses: { 200: json(ref('Application')) } } },
      // No note is seeded, so its URL keeps `applicationId` as a variable.
      '/applications/{applicationId}/notes/{noteId}': { get: { responses: { 200: json(ref('Note')) } } },
    },
    components: {
      schemas: {
        Application: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' } } },
        Note: { type: 'object', properties: { id: { type: 'string' }, applicationId: { type: 'string' } } },
      },
    },
  });
  const FILES = {
    'intake/intake-openapi.yaml': api('intake'),
    'intake/intake-mock-data.yaml': { domain: 'intake', ApplicationExample1: { id: 'a1', status: 'draft', assignedToId: 'worker-1' } },
    'intake/intake-state-machine.yaml': {
      domain: 'intake',
      machines: [{ object: 'Application', initialState: 'draft', actions: [{ id: 'submit', transition: { from: 'draft', to: 'submitted' } }] }],
    },
    'eligibility/eligibility-openapi.yaml': api('eligibility'),
    'eligibility/eligibility-mock-data.yaml': { domain: 'eligibility', ApplicationExample1: { id: 'b1', status: 'open' } },
  };

  let dir;
  let collection;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'postman-'));
    for (const [name, content] of Object.entries(FILES)) {
      mkdirSync(join(dir, name, '..'), { recursive: true });
      writeFileSync(join(dir, name), yaml.dump(content));
    }
    collection = generate(ownFiles(dir).map(load), 'postman', { baseUrl: 'http://example.test' });
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const folder = (context) => collection.item.find((f) => f.name === context).item.find((f) => f.name === 'Applications');

  test('each context has its own folder, with its own resource folder', () => {
    assert.deepEqual(collection.item.map((f) => f.name).sort(), ['eligibility', 'intake']);
    assert.ok(folder('intake').item.some((r) => r.request.url.raw.endsWith('/intake/applications/a1')));
    assert.ok(folder('eligibility').item.some((r) => r.request.url.raw.endsWith('/eligibility/applications/b1')));
  });

  test('variables are named with their context, and each a URL leaves in is declared once', () => {
    const keys = collection.variable.map((v) => v.key);
    assert.deepEqual(keys.sort(), [
      'baseUrl',
      'eligibility.applicationId', 'eligibility.callerId',
      'intake.applicationId', 'intake.callerId',
    ]);
    const value = (key) => collection.variable.find((v) => v.key === key).value;
    assert.equal(value('intake.applicationId'), 'a1', "a seeded record's value, from its own context");
    assert.equal(value('eligibility.applicationId'), 'b1');
  });

  test('every variable a request uses is declared', () => {
    const used = new Set(JSON.stringify(collection.item).match(/\{\{[^}]+\}\}/g).map((v) => v.slice(2, -2)));
    const declared = new Set(collection.variable.map((v) => v.key));
    assert.deepEqual([...used].filter((v) => !declared.has(v)), []);
  });

  test("a transition uses its own context's state machine and caller", () => {
    const submit = folder('intake').item.find((r) => r.request.method === 'POST');
    assert.equal(submit.request.header.find((h) => h.key === 'X-Caller-Id').value, '{{intake.callerId}}');
    assert.equal(collection.variable.find((v) => v.key === 'intake.callerId').value, 'worker-1');

    const other = folder('eligibility').item.find((r) => r.request.method === 'POST');
    assert.equal(other.request.header.find((h) => h.key === 'X-Caller-Id').value, '{{eligibility.callerId}}');
  });
});

describe('generate(docs, "postman") — a resource named like its API', () => {
  // OpenAPI paths are relative to the server's address, so the tickets API's
  // `/tickets` is at `/tickets/tickets`, not at the base path alone.
  const FILES = {
    'tickets-openapi.yaml': {
      openapi: '3.1.0',
      info: { title: 'Tickets', version: '1.0.0', 'x-domain': 'tickets' },
      servers: [{ url: 'http://localhost:1080/tickets' }],
      paths: {
        '/tickets': { get: { responses: { 200: json(ref('TicketList')) } } },
        '/tickets/{ticketId}': { get: { responses: { 200: json(ref('Ticket')) } } },
      },
      components: {
        schemas: {
          Ticket: { type: 'object', properties: { id: { type: 'string' } } },
          TicketList: list('Ticket'),
        },
      },
    },
    'tickets-mock-data.yaml': { domain: 'tickets', TicketExample1: { id: 'k1' } },
  };

  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'postman-'));
    for (const [name, content] of Object.entries(FILES)) writeFileSync(join(dir, name), yaml.dump(content));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("every path gets the API's base path once", () => {
    const collection = generate(ownFiles(dir).map(load), 'postman', { baseUrl: 'http://example.test' });
    const raws = JSON.stringify(collection).match(/\{\{baseUrl\}\}[^"]*/g);
    assert.ok(raws.includes('{{baseUrl}}/tickets/tickets'));
    assert.ok(raws.includes('{{baseUrl}}/tickets/tickets/k1'));
    assert.ok(!raws.some((raw) => /^\{\{baseUrl\}\}\/tickets(\/k1)?(\?|$)/.test(raw)),
      'no request leaves out the base path');
  });

  test('a set with no package name is called API Collection', () => {
    const collection = generate(ownFiles(dir).map(load), 'postman');
    assert.equal(collection.info.name, 'API Collection');
  });

  test("a set is named by its package's name", () => {
    const docs = ownFiles(dir).map(load);
    const manifest = load({ path: join(dir, 'blueprint.yaml'), relativePath: 'blueprint.yaml', package: '@your-org/tickets', type: 'package', content: { sources: ['.'] } });
    const collection = generate([manifest, ...docs], 'postman');
    assert.equal(collection.info.name, '@your-org/tickets API Collection');
  });
});
