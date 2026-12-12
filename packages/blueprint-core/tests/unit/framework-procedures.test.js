/**
 * The framework's procedures, such as requestTimer, which every state machine
 * has without naming the file they're in, as every Smithy model includes its
 * prelude. A document's own procedure of the same id wins over them.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { readStateMachines, inheritedOf, FRAMEWORK_PROCEDURES } from '../../src/contract-readers.js';
import { validate } from '../../src/validate.js';

/** A state machine of the framework's package, at its path within it. */
const library = (path, content) => toDoc({
  path: `/set/${path}`, relativePath: `packages/@codeforamerica/blueprint-core/${path}`, package: '@codeforamerica/blueprint-core',
  type: 'state-machine', content: { $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml', version: '1.0', ...content },
});

const framework = library(FRAMEWORK_PROCEDURES, {
  procedures: [
    { id: 'requestTimer', parameters: ['timerId'], emit: { type: 'platform.timer.requested' } },
    { id: 'cancelTimer', parameters: ['timerId'], emit: { type: 'platform.timer.cancelled' } },
  ],
});
const machine = (extra = {}) => toDoc({
  path: '/set/domains/intake/intake-state-machine.yaml',
  relativePath: 'domains/intake/intake-state-machine.yaml',
  type: 'state-machine',
  content: {
    $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml', version: '1.0', domain: 'intake', ...extra,
    machines: [{ object: 'Application', states: [{ id: 'draft' }], initialState: 'draft', actions: [{ id: 'submit', steps: [{ call: 'requestTimer' }] }] }],
  },
});

describe("the framework's procedures", () => {
  test('every state machine has them, without extends', () => {
    const [entry] = readStateMachines([framework, machine()]);
    assert.deepEqual(entry.stateMachine._platformProcedures.map((p) => p.id), ['requestTimer', 'cancelTimer']);
  });

  test("a document's own procedure of the same id wins over the framework's", () => {
    const [entry] = readStateMachines([framework, machine({ procedures: [{ id: 'cancelTimer', parameters: ['timerId', 'reason'] }] })]);
    assert.deepEqual(inheritedOf([framework]).procedures.map((p) => p.id), ['requestTimer', 'cancelTimer']);
    assert.deepEqual(entry.stateMachine.procedures.find((p) => p.id === 'cancelTimer').parameters, ['timerId', 'reason']);
  });

  test('validation counts them as declared, so a call to one is no unknown-callable', () => {
    const errors = validate([framework, machine()]).results.flatMap((r) => r.errors);
    assert.ok(!errors.some((e) => e.rule === 'unknown-callable'), errors.map((e) => e.message).join('\n'));
  });
});

test('a document that still declares extends is refused, saying what to write instead', () => {
  const errors = validate([framework, machine({ extends: '../platform/platform-state-machine.yaml' })]).results.flatMap((r) => r.errors);
  assert.ok(errors.some((e) => e.rule === 'extends-removed' && e.message.includes('write a role check as actors on the guard')));
});
