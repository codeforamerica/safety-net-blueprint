/**
 * Unit tests for build/overlays.js
 *
 * The dispatcher: works out which documents each action targets and applies
 * the action to each. Applying one action to one document is the Overlay
 * Specification implementation in overlay/overlay-resolver.js, tested there.
 *
 * Ported from the CLI's applyOverlayWithTargets tests.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { applyOverlays } from '../../../src/build/overlays.js';
import { doc } from '../../helpers/docs.js';

const apiSpec = (relativePath, paths = { '/items': { get: {} } }) => doc(
  { openapi: '3.1.0', info: { title: 'Test', version: '1.0.0' }, paths },
  { relativePath, type: 'openapi' }
);

const stateMachine = (relativePath, content) => doc(
  { $schema: 'https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml', ...content },
  { relativePath, type: 'state-machine' }
);

describe('applyOverlays', () => {
  test('applies an action to the document it targets', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const result = applyOverlays([intake], [{
      info: { title: 'Test Overlay', version: '1.0.0' },
      actions: [{ target: '$.info', update: { 'x-owner': 'state-team' } }],
    }]);

    assert.equal(result.docs[0].content.info['x-owner'], 'state-team');
    assert.equal(result.warnings.length, 0);
    assert.equal(result.applied.length, 1);
  });

  test('leaves documents the action does not target untouched', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const result = applyOverlays([intake, eligibility], [{
      extends: 'domains/intake/intake-openapi.yaml',
      actions: [{
        target: '$.info',
        update: { 'x-owner': 'state-team' },
      }],
    }]);

    assert.equal(result.docs[0].content.info['x-owner'], 'state-team');
    assert.equal(result.docs[1], eligibility);
  });

  test('applies overlays in order, so a later one wins', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const result = applyOverlays([intake], [
      { actions: [{ target: '$.info', update: { 'x-owner': 'first' } }] },
      { actions: [{ target: '$.info', update: { 'x-owner': 'second' } }] },
    ]);

    assert.equal(result.docs[0].content.info['x-owner'], 'second');
    assert.equal(result.applied.length, 2);
  });

  test('an action targeting nothing stops the build', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    assert.throws(() => applyOverlays([intake], [{ actions: [{ target: '$.webhooks', update: {} }] }]),
      /An overlay can't be applied:\n  - Target \$\.webhooks does not exist in any file/);
  });

  test('an add of a top-level key applies where the key is absent', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const result = applyOverlays([intake], [{ actions: [{ target: '$.webhooks', add: { ping: {} } }] }]);

    assert.deepEqual(result.docs[0].content.webhooks, { ping: {} });
  });

  test('an add of a key that is already there stops the build, saying what to use instead', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    assert.throws(() => applyOverlays([intake], [{ actions: [{ target: '$.info.title', add: 'Other' }] }]),
      /An overlay can't be applied:\n  - add: \$\.info\.title already exists; use update or replace to change it .* in domains\/intake\/intake-openapi\.yaml/);
  });

  test("a $ref the overlay's file wasn't read for stops the build", () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    assert.throws(() => applyOverlays([intake], [{ actions: [{ target: '$.info', replace: { $ref: './info.yaml' } }] }]),
      /An overlay can't be applied:\n  - Cannot resolve \$ref in replace action/);
  });

  test("an overlay that changes a schema so an example no longer matches stops the build, naming the example", () => {
    const transcripts = doc(
      {
        openapi: '3.1.0', info: { title: 'T', version: '1.0.0' }, paths: {},
        components: {
          schemas: { Transcript: { type: 'object', properties: { subjectType: { type: 'string' } } } },
          examples: { TranscriptExample1: { value: { subjectType: 'interview' } } },
        },
      },
      { relativePath: 'packages/@x/t/t-openapi.yaml', type: 'openapi' },
    );
    const narrow = { info: { title: 'Subject types' }, actions: [
      { target: '$.components.schemas.Transcript.properties.subjectType', description: 'Only outside', update: { enum: ['outside'] } },
    ] };
    assert.throws(() => applyOverlays([transcripts], [narrow]), (error) =>
      error.message.includes("TranscriptExample1 in packages/@x/t/t-openapi.yaml no longer matches its schema as the overlays change it: /subjectType: must be one of outside (changed by: Only outside)"));

    const alsoExample = { ...narrow, actions: [...narrow.actions, { target: '$.components.examples.TranscriptExample1.value.subjectType', update: 'outside' }] };
    assert.doesNotThrow(() => applyOverlays([transcripts], [alsoExample]));
  });

  // ---------------------------------------------------------------------------
  // Authored content
  //
  // A state machine or rules document is authored by the blueprint and
  // extended by a state. `update:` with an array replaces the whole list, so
  // the baseline entries vanish — almost never what was meant.
  // ---------------------------------------------------------------------------

  test('adds to an array with update:, keeping the baseline entries', () => {
    const machine = stateMachine('domains/test/test-state-machine.yaml', {
      domain: 'test',
      states: [{ id: 'draft' }, { id: 'published' }],
    });

    const result = applyOverlays([machine], [{
      actions: [{ target: '$.states', description: 'Add a state', update: [{ id: 'active' }] }],
    }]);

    assert.deepEqual(result.docs[0].content.states.map((state) => state.id), ['draft', 'published', 'active']);
    assert.deepEqual(result.warnings, []);
  });

  test('warns that append: is deprecated', () => {
    const machine = stateMachine('domains/test/test-state-machine.yaml', {
      domain: 'test',
      states: [{ id: 'draft' }],
    });

    const result = applyOverlays([machine], [{
      actions: [{ target: '$.states', description: 'Add a state', append: [{ id: 'active' }] }],
    }]);

    assert.deepEqual(result.docs[0].content.states.map((state) => state.id), ['draft', 'active']);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /"append:" .* is deprecated: "update:" adds to an array/);
  });

  test('does not warn when update: sets an object on an authored document', () => {
    const machine = stateMachine('domains/test/test-state-machine.yaml', {
      domain: 'test',
      context: { owner: 'baseline' },
    });

    const result = applyOverlays([machine], [{
      actions: [{ target: '$.context', update: { owner: 'state' } }],
    }]);

    assert.deepEqual(result.warnings, []);
  });

  // ---------------------------------------------------------------------------
  // Pass contract
  // ---------------------------------------------------------------------------

  test('no overlays is a no-op', () => {
    const input = [apiSpec('domains/intake/intake-openapi.yaml')];
    const result = applyOverlays(input, []);

    assert.equal(result.docs, input);
    assert.deepEqual(result.applied, []);
  });

  test('an overlay carrying only config: contributes no actions', () => {
    // Configuration is read separately by resolve; there is nothing to apply.
    const input = [apiSpec('domains/intake/intake-openapi.yaml')];
    const result = applyOverlays(input, [{ overlay: '1.0.0', config: { 'x-casing': 'snake_case' } }]);

    assert.equal(result.docs, input);
    assert.deepEqual(result.applied, []);
    assert.deepEqual(result.warnings, []);
  });

  test('reports each application with its target document', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const result = applyOverlays([intake], [{
      actions: [{ target: '$.info', description: 'Tag the owner', update: { 'x-owner': 'state-team' } }],
    }]);

    assert.equal(result.applied.length, 1);
    assert.match(result.applied[0], /Tag the owner -> domains\/intake\/intake-openapi\.yaml/);
  });
});
