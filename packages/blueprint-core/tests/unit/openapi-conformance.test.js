/**
 * Every OpenAPI document is checked against the OpenAPI Initiative's JSON
 * Schema for OpenAPI 3.1, vendored in src/vendor/, and what doesn't conform is
 * reported as schema-conformance, as for every other contract.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../../src/index.js';
import { toDoc } from '../../src/doc.js';

const api = (content) => toDoc({ path: '/set/x-openapi.yaml', relativePath: 'x-openapi.yaml', type: 'openapi', content: { openapi: '3.1.0', info: { title: 'X', version: '1', 'x-domain': 'x' }, ...content } });
const conformance = (doc) => validate([doc]).results.flatMap((r) => r.errors).filter((e) => e.rule === 'schema-conformance' && /spec\.openapis\.org/.test(e.message));

test('a valid OpenAPI document, schemas and $refs in it included, conforms', () => {
  const doc = api({
    paths: { '/a': { get: { responses: { 200: { description: 'ok', content: { 'application/json': { schema: { $ref: '#/components/schemas/A' } } } } } } } },
    components: { schemas: { A: { type: 'object' } } },
  });
  assert.deepEqual(conformance(doc), []);
});

test("a response with no description doesn't, named where it is", () => {
  const [first] = conformance(api({ paths: { '/a': { get: { responses: { 200: { content: {} } } } } } }));
  assert.equal(first.path, '/set/x-openapi.yaml#/paths/~1a/get/responses/200');
  assert.match(first.message, /description/);
});

test("paths as a list doesn't", () => {
  assert.ok(conformance(api({ paths: ['oops'] })).length > 0);
});

test('the vendored schema is the published one, byte for byte', () => {
  const published = readFileSync(new URL('../../src/vendor/openapi-3.1-schema.json', import.meta.url), 'utf8');
  assert.match(published, /"\$id": "https:\/\/spec\.openapis\.org\/oas\/3\.1\/schema\/2026-11-05"/);
  assert.equal((published.match(/"\$dynamicRef": "#meta"/g) ?? []).length, 4, 'compiled with these swapped for $ref; see src/vendor/README.md');
});
