/**
 * An API's inline examples, checked against the schemas they illustrate,
 * following $refs within the set by path or by a package's URL.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../../../src/validate.js';
import { toDoc } from '../../../src/doc.js';

const shared = toDoc({
  path: '/set/packages/@x/common/schemas/status.yaml',
  relativePath: 'packages/@x/common/schemas/status.yaml',
  url: 'https://example.org/common/schemas/status.yaml',
  type: 'json-schema',
  content: { Status: { type: 'string', enum: ['open', 'closed'] } },
});

const api = (application, example) => toDoc({
  path: '/set/domains/intake/intake-openapi.yaml',
  relativePath: 'domains/intake/intake-openapi.yaml',
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
    paths: {},
    components: {
      schemas: {
        Application: application,
        Local: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
      },
      examples: { ApplicationExample1: { value: example } },
    },
  },
});

const exampleErrors = (docs) => validate(docs).results.flatMap((r) => r.errors).filter((e) => e.rule === 'invalid-example');

describe('invalid-example', () => {
  test('an example missing a required field is reported, naming it', () => {
    const errors = exampleErrors([api({ type: 'object', required: ['id', 'status'], properties: { id: { type: 'string' }, status: { type: 'string' } } }, { id: 'a1' })]);
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /^Example 'ApplicationExample1': must have required property 'status'$/);
  });

  test('a $ref to a schema in the same document, or in a package by its URL, is followed', () => {
    const schema = {
      type: 'object',
      properties: {
        applicant: { $ref: '#/components/schemas/Local' },
        status: { $ref: 'https://example.org/common/schemas/status.yaml#/Status' },
      },
    };
    assert.deepEqual(exampleErrors([shared, api(schema, { applicant: { name: 'Rosa' }, status: 'open' })]), []);
    const errors = exampleErrors([shared, api(schema, { applicant: {}, status: 'pending' })]);
    assert.deepEqual(errors.map((e) => e.message).sort(), [
      "Example 'ApplicationExample1'/applicant: must have required property 'name'",
      "Example 'ApplicationExample1'/status: must be one of open, closed",
    ]);
  });

  test('a schema that refers to itself is checked without looping', () => {
    const schema = { type: 'object', properties: { parent: { $ref: '#/components/schemas/Application' }, id: { type: 'string' } } };
    assert.deepEqual(exampleErrors([api(schema, { id: 'a1', parent: { id: 'a0' } })]), []);
  });

  test('an example whose schema the document does not declare is left alone', () => {
    const d = api({ type: 'string' }, { anything: true });
    d.content.components.examples = { OtherExample1: { value: { anything: true } } };
    assert.deepEqual(exampleErrors([d]), []);
  });
});
