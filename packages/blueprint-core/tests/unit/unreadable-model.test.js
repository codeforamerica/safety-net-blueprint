/**
 * An OpenAPI document or a state machine whose model can't be built is an
 * error on that file, and validation goes on to report everything else.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../../src/index.js';
import { toDoc } from '../../src/doc.js';

const STATE_MACHINE = 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml';
const rulesOf = (doc) => validate([doc]).results.flatMap((r) => r.errors).map((e) => e.rule);

test('a state machine whose content can\'t be read as one', () => {
  const doc = toDoc({ path: '/set/x-state-machine.yaml', relativePath: 'x-state-machine.yaml', type: 'state-machine', content: { $schema: STATE_MACHINE, domain: 'x', machines: 'not a list' } });
  assert.equal(doc.model, null);
  assert.ok(rulesOf(doc).includes('unreadable-model'));
});

test("an OpenAPI document whose content can't be read as one", () => {
  const doc = toDoc({ path: '/set/x-openapi.yaml', relativePath: 'x-openapi.yaml', type: 'openapi', content: 'not an object' });
  assert.equal(doc.model, null);
  assert.ok(rulesOf(doc).includes('unreadable-model'));
});

test('a document of a type with no model is not reported', () => {
  const doc = toDoc({ path: '/set/x-schema.yaml', relativePath: 'x-schema.yaml', type: 'schema', content: { type: 'object' } });
  assert.equal(doc.model, null);
  assert.ok(!rulesOf(doc).includes('unreadable-model'));
});
