/**
 * Every x- extension a contract has is checked against the framework's
 * definition of it, base-contracts/defs/extensions.yaml.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { toDoc } from '../../../src/doc.js';
import { extensionErrors } from '../../../src/validator/extension-validator.js';

const here = dirname(fileURLToPath(import.meta.url));
const definitions = yaml.load(readFileSync(join(here, '../../../base-contracts/defs/extensions.yaml'), 'utf8'));

const api = (content) => toDoc({
  path: '/set/domains/intake/intake-openapi.yaml',
  relativePath: 'domains/intake/intake-openapi.yaml',
  type: 'openapi',
  content: { openapi: '3.1.0', info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' }, paths: {}, ...content },
});
const operation = (relationship) => api({ paths: { '/applications/evaluate': { post: { 'x-relationship': relationship, responses: {} } } } });
const messages = (doc) => extensionErrors(doc, definitions).map((e) => e.message);

describe('x-relationship', () => {
  test('a generated operation names its domain and its id', () => {
    assert.deepEqual(messages(operation({ type: 'ruleset', domain: 'intake', id: 'interviewFlags' })), []);
    assert.deepEqual(messages(operation({ type: 'ruleset', id: 'interviewFlags' })), [
      "x-relationship at /paths/~1applications~1evaluate/post/x-relationship: must have required property 'domain' (against extensions.yaml#/$defs/x-relationship)",
    ]);
  });

  test('external takes nothing but its type', () => {
    assert.deepEqual(messages(operation({ type: 'external' })), []);
    assert.deepEqual(messages(operation({ type: 'external', domain: 'communication' })), [
      'x-relationship at /paths/~1applications~1evaluate/post/x-relationship: must NOT have additional properties (against extensions.yaml#/$defs/x-relationship)',
    ]);
  });

  test('a type that is none of them is refused', () => {
    assert.deepEqual(messages(operation({ type: 'extrenal' })), [
      'x-relationship at /paths/~1applications~1evaluate/post/x-relationship: type must be equal to one of the allowed values (against extensions.yaml#/$defs/x-relationship)',
    ]);
  });

  test('a foreign key names its resource as it likes, type fk or none', () => {
    const field = { type: 'string', format: 'uuid', 'x-relationship': { resource: 'Queue', style: 'expand' } };
    assert.deepEqual(messages(api({ components: { schemas: { Task: { properties: { queueId: field } } } } })), []);
  });
});

describe('the other extensions', () => {
  test('values of their own shape pass', () => {
    assert.deepEqual(messages(api({
      info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake', 'x-api': 'interviews', 'x-status': 'beta' },
      components: { schemas: { Person: { properties: {
        ssn: { type: 'string', 'x-data-classification': ['pii', 'phi'] },
        status: { type: 'string', 'x-enum-source': { source: 'states[].id', machine: 'Application' } },
        provider: { type: 'string', 'x-enum-source': { registry: 'transcription-services' } },
        userId: { type: 'string', 'x-derived': 'object.id' },
      } } } },
    })), []);
  });

  test('a value outside its shape is refused, naming where it is', () => {
    assert.deepEqual(messages(api({ info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake', 'x-status': 'done' } })), [
      'x-status at /info/x-status: must be equal to one of the allowed values (against extensions.yaml#/$defs/x-status)',
    ]);
  });

  test('a sort field outside the safe lexical form is refused', () => {
    const list = api({ paths: { '/tasks': { get: { 'x-sortable': { fields: ['createdAt', 'name; drop'] }, responses: {} } } } });
    assert.equal(messages(list).length, 1);
    assert.match(messages(list)[0], /^x-sortable at \/paths\/~1tasks\/get\/x-sortable: fields\.1 must match pattern/);
  });

  test('x-pii is a boolean', () => {
    const person = (value) => api({ components: { schemas: { Person: { properties: { note: { type: 'string', 'x-pii': value } } } } } });
    assert.deepEqual(messages(person(true)), []);
    assert.deepEqual(messages(person('yes')), [
      'x-pii at /components/schemas/Person/properties/note/x-pii: must be boolean (against extensions.yaml#/$defs/x-pii)',
    ]);
  });

  test("x-caller on a security scheme names where each of the caller's fields comes from", () => {
    const scheme = (caller) => api({ components: { securitySchemes: { signIn: { type: 'http', scheme: 'bearer', 'x-caller': caller } } } });
    assert.deepEqual(messages(scheme({ id: 'userId', roles: 'roles', offices: 'offices' })), []);
    assert.equal(messages(scheme({ roles: ['roles'] })).length, 1);
    assert.match(messages(scheme({ roles: ['roles'] }))[0], /^x-caller at \/components\/securitySchemes\/signIn\/x-caller: /);
  });

  test("an x- field the framework doesn't define, a package's own, isn't checked", () => {
    assert.deepEqual(messages(api({ info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake', 'x-team': 42 } })), []);
  });

  test('a property or registry entry named like an extension is a name, not an extension', () => {
    assert.deepEqual(messages(api({ components: { schemas: { Odd: { properties: { 'x-status': { type: 'string' } } } } } })), []);
  });
});

describe('x-visibility', () => {
  test('is no longer read: validation warns where it remains, on the info or an operation', async () => {
    const { validate } = await import('../../../src/validate.js');
    const doc = api({
      info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake', 'x-visibility': 'public' },
      paths: { '/applications': { get: { 'x-visibility': 'internal', responses: {} } } },
    });
    const warned = validate([doc]).results.flatMap((r) => r.warnings).filter((w) => w.rule === 'x-visibility-ignored');
    assert.deepEqual(warned.map((w) => w.path.split('#')[1]), ['/info/x-visibility', '/paths/~1applications/get/x-visibility']);
  });
});
