/**
 * A contract names the schema it follows by the schema's URL, and says
 * nothing else about which version: no `version:`.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { validate } from '../../../src/validate.js';

const STATE_MACHINE = 'https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml';

/** A library of guards and procedures, the smallest state machine document. */
const machine = (content) => toDoc({
  path: '/set/domains/intake/intake-state-machine.yaml',
  relativePath: 'domains/intake/intake-state-machine.yaml',
  type: 'state-machine',
  content: { guards: [], ...content },
});
const errors = (doc, rule) => validate([doc]).results.flatMap((r) => r.errors).filter((e) => e.rule === rule).map((e) => e.message);

describe('$schema', () => {
  test('naming the schema by its URL is checked against it', () => {
    assert.deepEqual(errors(machine({ $schema: STATE_MACHINE }), 'schema-conformance'), []);
  });

  test('naming it by file name is an error giving its URL', () => {
    assert.deepEqual(errors(machine({ $schema: 'state-machine-schema.yaml' }), 'schema-conformance'), [
      `$schema names state-machine-schema.yaml, which is now ${STATE_MACHINE}. Name it by that URL: $schema: ${STATE_MACHINE} (against state-machine-schema.yaml)`,
    ]);
  });

  test('naming it by its URL from before it was core\'s is an error giving the one it has', () => {
    const old = 'https://blueprint.codeforamerica.org/schemas/state-machine-schema.yaml';
    assert.deepEqual(errors(machine({ $schema: old }), 'schema-conformance'), [
      `$schema names ${old}, which is now ${STATE_MACHINE}. Name it by that URL: $schema: ${STATE_MACHINE} (against ${old})`,
    ]);
  });
});

describe('version', () => {
  test('is refused, saying $schema names what the document follows', () => {
    assert.deepEqual(errors(machine({ $schema: STATE_MACHINE, version: '1.0' }), 'version-removed'), [
      'version is no longer read: $schema names the schema this document follows, by its URL. Remove version.',
    ]);
  });

  test('a document without one is clean', () => {
    assert.deepEqual(errors(machine({ $schema: STATE_MACHINE }), 'version-removed'), []);
  });
});
