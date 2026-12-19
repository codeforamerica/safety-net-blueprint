/**
 * A set's settings, as its blueprint.yaml makes them and build takes them:
 * checked against the schema, refused when a value isn't implemented yet, and
 * refused in an overlay's old config: block, with the lines to move.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../../../src/build.js';
import { doc } from '../../helpers/docs.js';

const api = doc(
  { openapi: '3.1.0', info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' }, paths: {} },
  { relativePath: 'domains/intake/intake-openapi.yaml', type: 'openapi' },
);

describe('build({ settings })', () => {
  test('the values that work today build', () => {
    assert.doesNotThrow(() => build([api], {
      settings: { casing: 'camelCase', pagination: { style: 'offset' }, search: { style: 'simple' }, relationships: { style: 'links-only' } },
    }));
  });

  test("a value the schema allows but nothing implements yet is refused, naming what works", () => {
    assert.throws(() => build([api], { settings: { casing: 'snake_case', pagination: { style: 'cursor' }, search: { style: 'filtered' } } }), (error) =>
      /casing: snake_case isn't implemented yet; only camelCase works so far\./.test(error.message)
      && /pagination\.style: cursor isn't implemented yet; only offset works so far\./.test(error.message)
      && /search\.style: filtered isn't implemented yet; only simple works so far\./.test(error.message)
      && /Remove it, or set it to the value that works\./.test(error.message));
  });

  test('a value the schema does not allow is refused, naming it', () => {
    assert.throws(() => build([api], { settings: { events: { source: 7 } } }), /build: settings don't match blueprint-schema\.yaml: events\/source must be string/);
  });

  test("a field that isn't a setting is refused, listing what are", () => {
    assert.throws(() => build([api], { settings: { url: 'https://example.org/' } }), /build: url is no setting\. Settings are events, relationships, casing, pagination, search, outputs, packages\./);
  });
});

describe("an overlay's config: block", () => {
  test('is refused, with the lines to put in blueprint.yaml', () => {
    const overlay = { overlay: '1.0.0', info: { title: 'State config', version: '1.0.0' }, config: {
      'x-event-type-prefix': 'gov.ca.dss.', 'x-relationship': { style: 'expand' }, 'x-capabilities': ['transcripts'],
    } };
    assert.throws(() => build([api], { overlays: [overlay] }), (error) =>
      /State config sets config, which the build no longer reads from overlays/.test(error.message)
      && /Move them to your set's blueprint\.yaml, beside your contracts:/.test(error.message)
      && error.message.includes('  relationships: {style: expand}\n')
      && error.message.includes('x-capabilities: a set chooses what it includes by the contract packages it depends on')
      && error.message.includes('x-event-type-prefix: event types are no longer prefixed. To say which deployment sent an event, give events.source')
      && /build with --spec=blueprint\.yaml/.test(error.message));
  });

  test('names a key that was never a setting, so it is left out', () => {
    const overlay = { overlay: '1.0.0', info: { title: 'Old', version: '1.0.0' }, config: { 'x-color': 'blue' } };
    assert.throws(() => build([api], { overlays: [overlay] }), /\(x-color is no setting; leave it out\.\)/);
  });
});
