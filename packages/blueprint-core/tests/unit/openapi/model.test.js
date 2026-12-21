/**
 * An OpenAPI document read as the resources it serves.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildApiModel } from '../../../src/openapi/model.js';
import { toDoc } from '../../../src/doc.js';
import { load } from '../../../src/load.browser.js';

const returns = (schema) => ({
  get: { responses: { 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } } } },
});

const intake = {
  openapi: '3.1.0',
  info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
  servers: [{ url: 'https://api.example.com/intake' }],
  paths: {
    '/applications': { get: {} },
    '/applications/{applicationId}': returns('Application'),
    '/applications/{applicationId}/submit': { post: {} },
    '/applications/{applicationId}/interview': { get: {} },
    '/applications/{applicationId}/verifications': { get: {} },
    '/applications/{applicationId}/verifications/{verificationId}': returns('Verification'),
    '/applications/{applicationId}/verifications/{verificationId}/satisfy': { post: {} },
  },
};

const byName = (model, name) => model.resources.find((r) => r.name === name);

describe('buildApiModel', () => {
  test('every server, with the path it puts the API under', () => {
    assert.deepEqual(buildApiModel(intake).servers, [{ url: 'https://api.example.com/intake', base: '/intake' }]);
    assert.deepEqual(buildApiModel({ ...intake, servers: [{ url: 'http://localhost:1080/platform/' }, { url: '/x-relationship' }] }).servers,
      [{ url: 'http://localhost:1080/platform/', base: '/platform' }, { url: '/x-relationship', base: '/x-relationship' }]);
    assert.deepEqual(buildApiModel({ ...intake, servers: undefined }).servers, []);
  });

  test('an address still a placeholder, as in the build, has no path yet', () => {
    assert.deepEqual(buildApiModel({ ...intake, servers: [{ url: '${INTAKE_URL}' }] }).servers, [{ url: '${INTAKE_URL}', base: '' }]);
  });

  test('a resource is named for the schema its item endpoint returns', () => {
    const model = buildApiModel(intake);
    assert.deepEqual(model.resources.map((r) => r.name), ['Application', 'Verification']);
  });

  test('resources name their parent and children by collection path', () => {
    const model = buildApiModel(intake);
    const application = byName(model, 'Application');
    const verification = byName(model, 'Verification');

    assert.equal(verification.parent, application.paths.collection);
    assert.deepEqual(application.children, [verification.paths.collection]);
    assert.equal(application.parent, null);
  });

  test('is plain data, the same after JSON', () => {
    const model = buildApiModel(intake);
    assert.deepEqual(JSON.parse(JSON.stringify(model)), model);
  });

  test('a resource knows its collection segment and item parameter', () => {
    const verification = byName(buildApiModel(intake), 'Verification');
    assert.deepEqual(verification.collection, { segment: 'verifications' });
    assert.deepEqual(verification.item, { parameter: 'verificationId' });
  });

  test('paths gives the item and collection paths', () => {
    const verification = byName(buildApiModel(intake), 'Verification');
    assert.equal(verification.paths.item, '/applications/{applicationId}/verifications/{verificationId}');
    assert.equal(verification.paths.collection, '/applications/{applicationId}/verifications');
  });

  test('actions and singletons are not resources', () => {
    // `/submit`, `/satisfy` and `/interview` end in a plain segment. They are
    // not modeled yet; a singleton will land on the resource that owns it.
    const model = buildApiModel(intake);
    assert.equal(model.resources.length, 2);
  });

  test('a nested resource has its ancestors even when they state no schema', () => {
    const model = buildApiModel({
      paths: { '/households/{householdId}/members/{memberId}': returns('Member') },
    });
    const member = byName(model, 'Member');

    const household = model.resources.find((r) => r.paths.collection === member.parent);
    assert.equal(household.name, null);
    assert.equal(household.collection.segment, 'households');
    assert.equal(member.paths.item, '/households/{householdId}/members/{memberId}');
  });

  test('a schema returned inline names nothing', () => {
    const model = buildApiModel({
      paths: { '/tasks/{taskId}': { get: { responses: { 200: { content: { 'application/json': { schema: { type: 'object' } } } } } } } },
    });
    assert.equal(model.resources[0].name, null);
  });
});

describe('Doc.model for an OpenAPI document', () => {
  test('is the API model', () => {
    const d = toDoc({ path: '/x/intake-openapi.yaml', relativePath: 'domains/intake/intake-openapi.yaml', type: 'openapi', content: intake });
    assert.deepEqual(d.model.resources.map((r) => r.name), ['Application', 'Verification']);
  });

  test('follows the content it has now, after a pass makes it again with load', () => {
    const d = toDoc({ path: '/x/intake-openapi.yaml', relativePath: 'domains/intake/intake-openapi.yaml', type: 'openapi', content: intake });
    const passed = load({ ...d, content: { ...intake, servers: [{ url: '/elsewhere' }] } });
    assert.equal(passed.model.servers[0].base, '/elsewhere');
  });

  test('stays null for AsyncAPI and JSON Schema', () => {
    assert.equal(toDoc({ path: '/x/a.yaml', type: 'asyncapi', content: { asyncapi: '3.0.0' } }).model, null);
    assert.equal(toDoc({ path: '/x/s.yaml', type: 'schema', content: { $defs: {} } }).model, null);
  });
});

describe('singletons', () => {
  const doc = {
    paths: {
      '/applications/{applicationId}': returns('Application'),
      '/applications/{applicationId}/household-info': { ...returns('HouseholdInfo'), patch: returns('HouseholdInfo').get },
      '/applications/{applicationId}/members': { get: {}, post: {} },
      '/applications/{applicationId}/members/{memberId}': returns('ApplicationMember'),
      '/applications/{applicationId}/notes': { get: {} },
      '/applications/{applicationId}/notes/{noteId}': returns('Note'),
      '/applications/{applicationId}/summary': { get: { ...returns('ApplicationSummaryResponse').get, 'x-relationship': { type: 'composition' } } },
      '/applications/{applicationId}/submit': { post: {} },
    },
  };
  const application = byName(buildApiModel(doc), 'Application');

  test('a path with no id of its own, read but never created, is its parent\'s singleton', () => {
    assert.deepEqual(application.singletons.map((s) => [s.name, s.singleton, s.paths.collection]),
      [['HouseholdInfo', true, '/applications/{applicationId}/household-info']]);
  });

  test('a list, a list with an item path, an action and a generated composition are not singletons', () => {
    const names = application.singletons.map((s) => s.collection.segment);
    for (const segment of ['members', 'notes', 'submit', 'summary']) assert.ok(!names.includes(segment), segment);
  });

  test('singletons are not top-level resources', () => {
    assert.equal(byName(buildApiModel(doc), 'HouseholdInfo'), undefined);
  });
});

describe('top-level singletons', () => {
  const one = (schema) => ({ get: { responses: { 200: { content: { 'application/json': { schema } } } } } });
  const model = buildApiModel({
    openapi: '3.1.0',
    info: { title: 'Platform', version: '1.0.0', 'x-domain': 'platform' },
    paths: {
      '/environment': one({ $ref: '#/components/schemas/Environment' }),
      '/events': one({ $ref: '#/components/schemas/EventList' }),
      '/users': { ...one({ type: 'object' }), post: {} },
      '/users/{userId}': one({ $ref: '#/components/schemas/User' }),
      '/users/me': one({ $ref: '#/components/schemas/User' }),
    },
    components: {
      schemas: {
        Environment: { type: 'object', properties: { name: { type: 'string' } } },
        EventList: { allOf: [{ $ref: 'https://contracts.codeforamerica.org/core/components/pagination.yaml#/Pagination' }] },
        User: { type: 'object' },
      },
    },
  });

  test('one object read at a path with no id, never created, with nothing beneath it, is a top-level singleton', () => {
    assert.deepEqual(model.singletons, [{ path: '/environment', name: 'Environment' }, { path: '/users/me', name: 'User' }]);
  });

  test('a list, or a path created with POST or with an item path beneath it, is not', () => {
    const paths = model.singletons.map((s) => s.path);
    for (const path of ['/events', '/users']) assert.ok(!paths.includes(path), path);
  });
});
