/**
 * Unit tests for executeTransition — operation.requestBody validation.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { createMemoryStore } from '../../src/stores/memory-store.js';
import { createInstance } from '../../src/instance.js';

// A store of this file's own, rather than one shared through a module-level
// singleton. In memory because these cases do not need a database — and
// because a fresh one per file is isolation they did not have before.
const store = createMemoryStore();
const instance = createInstance({ store });
import { executeTransition } from '../../src/state-machine-runner.js';
import { ROLES } from '../roles.js';

beforeEach(() => {
  store.clearAll('testresources');
  store.clearAll('platform/events');
});

function makeStateMachine() {
  return {
    domain: 'test',
    context: null,
    rules: [],
    guards: [],
  };
}

function makeMachine(actions) {
  return {
    object: 'Testresource',
    actions,
    guards: [],
    rules: [],
  };
}

// =============================================================================
// operation.schema.request — schema validation
// =============================================================================

test('executeTransition — passes when request body matches schema', async () => {
  store.insertResource('testresources', { id: 'res-1', status: 'open' });

  const machine = makeMachine([{
    id: 'close',
    transition: { from: 'open', to: 'closed' },
    guards: {},
    schema: {
      request: {
        type: 'object',
        required: ['reason'],
        properties: { reason: { type: 'string' } }
      }
    },
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-1',
    trigger: 'close',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine,
    rules: [],
    requestBody: { reason: 'done' }
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-1').status, 'closed');
});

test('executeTransition — returns 422 when request body fails schema', async () => {
  store.insertResource('testresources', { id: 'res-2', status: 'open' });

  const machine = makeMachine([{
    id: 'close',
    transition: { from: 'open', to: 'closed' },
    guards: {},
    schema: {
      request: {
        type: 'object',
        required: ['reason'],
        properties: { reason: { type: 'string' } }
      }
    },
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-2',
    trigger: 'close',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine,
    rules: [],
    requestBody: {} // missing required 'reason'
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.status, 422);
  // The message names what's wrong, not only the details.
  assert.strictEqual(result.error, 'The request body is invalid: reason is required.');
  assert.strictEqual(store.findById('testresources', 'res-2').status, 'open');
});

test('executeTransition — skips validation when no schema.request defined', async () => {
  store.insertResource('testresources', { id: 'res-3', status: 'open' });

  const machine = makeMachine([{
    id: 'close',
    transition: { from: 'open', to: 'closed' },
    guards: {},
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-3',
    trigger: 'close',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine,
    rules: [],
    requestBody: {}
  });

  assert.strictEqual(result.success, true);
});

// =============================================================================
// executeTransition — OR semantics guard evaluation
// =============================================================================

test('executeTransition — caller role absent from all clauses → 403', async () => {
  store.insertResource('testresources', { id: 'res-or-1', status: 'pending', assignedToId: null });

  const machine = makeMachine([{
    id: 'claim',
    transition: { from: 'pending', to: 'in_progress' },
    guards: [
      { actors: [ROLES.CASE_WORKER], conditions: ['taskIsUnassigned'] },
      { actors: ['supervisor'], conditions: [] },
    ],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-or-1',
    trigger: 'claim',
    callerId: 'applicant-1',
    callerRoles: ['applicant'],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'taskIsUnassigned', condition: 'object.assignedToId == null' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.status, 403);
  assert.ok(result.error.includes('claim'), `expected error to mention action name, got: ${result.error}`);
  assert.strictEqual(store.findById('testresources', 'res-or-1').status, 'pending');
});

test('executeTransition — first clause fails, second clause passes → 200', async () => {
  store.insertResource('testresources', { id: 'res-or-2', status: 'pending', assignedToId: 'other-worker' });

  const machine = makeMachine([{
    id: 'escalate',
    transition: { from: 'pending', to: 'escalated' },
    guards: [
      { actors: [ROLES.CASE_WORKER], conditions: ['callerIsAssignedWorker'] },
      { actors: ['supervisor'], conditions: [] },
    ],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-or-2',
    trigger: 'escalate',
    callerId: 'sup-1',
    callerRoles: ['supervisor'],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'callerIsAssignedWorker', condition: 'object.assignedToId == caller.id' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-or-2').status, 'escalated');
});

test('executeTransition — caller role matches but all conditions fail → 409', async () => {
  store.insertResource('testresources', { id: 'res-or-3', status: 'pending', assignedToId: 'other-worker' });

  const machine = makeMachine([{
    id: 'escalate',
    transition: { from: 'pending', to: 'escalated' },
    guards: [
      { actors: [ROLES.CASE_WORKER], conditions: ['callerIsAssignedWorker'] },
    ],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-or-3',
    trigger: 'escalate',
    callerId: 'worker-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'callerIsAssignedWorker', condition: 'object.assignedToId == caller.id' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.status, 409);
  assert.strictEqual(store.findById('testresources', 'res-or-3').status, 'pending');
});

// =============================================================================
// executeTransition — CEL condition guards (new format)
// =============================================================================

test('executeTransition — CEL condition guard passes, transition succeeds', async () => {
  store.insertResource('testresources', { id: 'res-cel-1', status: 'pending', assignedToId: null });

  const machine = makeMachine([{
    id: 'claim',
    transition: { from: 'pending', to: 'in_progress' },
    guards: [{ actors: [ROLES.CASE_WORKER], conditions: ['taskIsUnassigned'] }],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-cel-1',
    trigger: 'claim',
    callerId: 'worker-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'taskIsUnassigned', condition: 'object.assignedToId == null' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-cel-1').status, 'in_progress');
});

test('executeTransition — CEL condition guard fails → 409, resource unchanged', async () => {
  store.insertResource('testresources', { id: 'res-cel-2', status: 'pending', assignedToId: 'other-worker' });

  const machine = makeMachine([{
    id: 'claim',
    transition: { from: 'pending', to: 'in_progress' },
    guards: [{ actors: [ROLES.CASE_WORKER], conditions: ['taskIsUnassigned'] }],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-cel-2',
    trigger: 'claim',
    callerId: 'worker-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'taskIsUnassigned', condition: 'object.assignedToId == null' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.status, 409);
  assert.ok(result.error.includes('claim'), `expected error to mention action name, got: ${result.error}`);
  assert.strictEqual(store.findById('testresources', 'res-cel-2').status, 'pending');
});

test('executeTransition — caller.id CEL guard passes when IDs match', async () => {
  store.insertResource('testresources', { id: 'res-cel-3', status: 'in_progress', assignedToId: 'worker-1' });

  const machine = makeMachine([{
    id: 'complete',
    transition: { from: 'in_progress', to: 'completed' },
    guards: [{ actors: [ROLES.CASE_WORKER], conditions: ['callerIsAssignedWorker'] }],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-cel-3',
    trigger: 'complete',
    callerId: 'worker-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'callerIsAssignedWorker', condition: 'object.assignedToId == caller.id' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-cel-3').status, 'completed');
});

test('executeTransition — caller.id CEL guard fails when different worker → 409', async () => {
  store.insertResource('testresources', { id: 'res-cel-4', status: 'in_progress', assignedToId: 'worker-1' });

  const machine = makeMachine([{
    id: 'complete',
    transition: { from: 'in_progress', to: 'completed' },
    guards: [{ actors: [ROLES.CASE_WORKER], conditions: ['callerIsAssignedWorker'] }],
    steps: []
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-cel-4',
    trigger: 'complete',
    callerId: 'worker-2',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: { ...makeStateMachine(), guards: [{ id: 'callerIsAssignedWorker', condition: 'object.assignedToId == caller.id' }] },
    machine,
    rules: []
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.status, 409);
  assert.strictEqual(store.findById('testresources', 'res-cel-4').status, 'in_progress');
});

// =============================================================================
// executeTransition — steps execution (new format)
// =============================================================================

test('executeTransition — set: step mutates field on transition', async () => {
  store.insertResource('testresources', { id: 'res-steps-1', status: 'pending', assignedToId: null });

  const machine = makeMachine([{
    id: 'claim',
    transition: { from: 'pending', to: 'in_progress' },
    guards: [],
    steps: [{ set: { field: 'assignedToId', value: '$caller.id' } }]
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-1',
    trigger: 'claim',
    callerId: 'worker-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  const updated = store.findById('testresources', 'res-steps-1');
  assert.strictEqual(updated.status, 'in_progress');
  assert.strictEqual(updated.assignedToId, 'worker-1');
});

test('executeTransition — emit: step stores event in database', async () => {
  store.insertResource('testresources', { id: 'res-steps-2', status: 'pending' });

  const machine = makeMachine([{
    id: 'submit',
    transition: { from: 'pending', to: 'submitted' },
    guards: [],
    steps: [{ emit: { type: 'test.testresource.submitted', data: { resourceId: '$object.id' } } }]
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-2',
    trigger: 'submit',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine,
    rules: [],
    now: '2025-01-01T00:00:00Z'
  });

  assert.strictEqual(result.success, true);
  const { items: events } = store.findAll('platform/events', {});
  const emitted = events.find(e => e.type === 'test.testresource.submitted');
  assert.ok(emitted, 'submitted event should be stored in events collection');
  assert.strictEqual(emitted.subject, 'res-steps-2');
  assert.strictEqual(emitted.data.resourceId, 'res-steps-2');
});

test('executeTransition — an emitted event records who acted and carries the trace', async () => {
  store.insertResource('testresources', { id: 'res-steps-auth', status: 'pending' });
  const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';

  const result = await executeTransition({
    store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-auth',
    trigger: 'submit',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine: makeStateMachine(),
    machine: makeMachine([{
      id: 'submit',
      transition: { from: 'pending', to: 'submitted' },
      steps: [{ emit: { type: 'test.testresource.submitted' } }]
    }]),
    traceparent,
    now: '2025-01-01T00:00:00Z'
  });

  assert.strictEqual(result.success, true);
  const emitted = store.findAll('platform/events', {}).items.find(e => e.type === 'test.testresource.submitted');
  assert.strictEqual(emitted.authid, 'user-1');
  assert.strictEqual(emitted.authtype, 'user');
  assert.strictEqual(emitted.traceparent, traceparent);
  assert.ok(!('data' in emitted), 'an emit with no data carries none');
  assert.ok(!('causationid' in emitted), 'a transition a request started has no causing event');
});

test('executeTransition — emit: subject override uses value expression instead of resourceId', async () => {
  store.insertResource('testresources', { id: 'res-steps-2b', status: 'pending', parentId: 'parent-app-99' });

  const machine = makeMachine([{
    id: 'complete',
    transition: { from: 'pending', to: 'completed' },
    guards: [],
    steps: [{ emit: { type: 'eligibility.determination.completed', subject: '$object.parentId', data: {} } }]
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-2b',
    trigger: 'complete',
    callerId: 'system',
    callerRoles: ['system'],
    stateMachine: makeStateMachine(),
    machine,
    rules: [],
    now: '2025-01-01T00:00:00Z'
  });

  assert.strictEqual(result.success, true);
  const { items: events } = store.findAll('platform/events', {});
  const emitted = events.find(e => e.type === 'eligibility.determination.completed');
  assert.ok(emitted, 'the completed event should be stored');
  assert.strictEqual(emitted.subject, 'parent-app-99', 'subject should be the overridden value, not the resource id');
});

test('executeTransition — if: step runs correct branch based on resource state', async () => {
  store.insertResource('testresources', { id: 'res-steps-3', status: 'pending', isExpedited: false });

  const machine = makeMachine([{
    id: 'route',
    transition: { from: 'pending', to: 'routed' },
    guards: [],
    steps: [{
      if: 'has(object.isExpedited) && object.isExpedited == true',
      then: [{ set: { field: 'priority', value: 'high' } }],
      else: [{ set: { field: 'priority', value: 'normal' } }]
    }]
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-3',
    trigger: 'route',
    callerId: 'system',
    callerRoles: ['system'],
    stateMachine: makeStateMachine(),
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-steps-3').priority, 'normal');
});

test('executeTransition — if: true branch runs when condition met', async () => {
  store.insertResource('testresources', { id: 'res-steps-4', status: 'pending', isExpedited: true });

  const machine = makeMachine([{
    id: 'route',
    transition: { from: 'pending', to: 'routed' },
    guards: [],
    steps: [{
      if: 'has(object.isExpedited) && object.isExpedited == true',
      then: [{ set: { field: 'priority', value: 'high' } }],
      else: [{ set: { field: 'priority', value: 'normal' } }]
    }]
  }]);

  const result = await executeTransition({
    store: store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-steps-4',
    trigger: 'route',
    callerId: 'system',
    callerRoles: ['system'],
    stateMachine: makeStateMachine(),
    machine,
    rules: []
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(store.findById('testresources', 'res-steps-4').priority, 'high');
});

test('executeTransition — a body its schema refuses is 422, even when a condition reads it', async () => {
  store.insertResource('testresources', { id: 'res-order', status: 'pending' });
  const stateMachine = { ...makeStateMachine(), guards: [{ id: 'atIsSet', condition: 'has(request.at)' }] };
  const result = await executeTransition({
    store,
    instance,
    resourceName: 'testresources',
    resourceId: 'res-order',
    trigger: 'stamp',
    callerId: 'user-1',
    callerRoles: [ROLES.CASE_WORKER],
    stateMachine,
    machine: makeMachine([{
      id: 'stamp',
      guards: [{ conditions: ['atIsSet'] }],
      schema: { request: { type: 'object', required: ['at'], properties: { at: { type: 'string' } } } },
      steps: [{ set: { field: 'stampedAt', value: '$request.at' } }],
    }]),
    requestBody: {},
    now: '2025-01-01T00:00:00Z',
  });
  assert.strictEqual(result.status, 422);
});

// =============================================================================
// response: — what an action answers with
// =============================================================================

/** Answers every call to an operation with `body`, as a server adapter would. */
const answering = (body) => ({ perform: async () => ({ ok: true, status: 200, body }) });

const connecting = (response) => makeMachine([{
  id: 'connect',
  transition: { from: 'open' },
  steps: [{ call: { operationId: 'connectTestAdapter' }, bind: '$connection' }],
  ...(response ? { response } : {}),
}]);

const connect = (machine, stepCalls) => executeTransition({
  store, instance, stepCalls, resourceName: 'testresources', resourceId: 'res-1', trigger: 'connect',
  callerId: 'user-1', callerRoles: [ROLES.CASE_WORKER], stateMachine: makeStateMachine(), machine, rules: [],
});

test('executeTransition — without response:, an action answers with the record', async () => {
  store.insertResource('testresources', { id: 'res-1', status: 'open' });
  const result = await connect(connecting(null), answering({ url: 'wss://x', metadata: { t: 1 } }));
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.result.id, 'res-1');
});

test('executeTransition — with response:, it answers with the payload, read from what a call bound', async () => {
  store.insertResource('testresources', { id: 'res-1', status: 'open' });
  const machine = connecting({
    schema: { type: 'object' },
    payload: { url: '$connection.url', expiresIn: '$connection.expiresIn', transcriptId: '$object.id' },
  });
  const result = await connect(machine, answering({ url: 'wss://x', expiresIn: 60, metadata: { t: 1 } }));
  assert.strictEqual(result.success, true);
  // The adapter's metadata isn't passed on: only what the payload names.
  assert.deepStrictEqual(result.result, { url: 'wss://x', expiresIn: 60, transcriptId: 'res-1' });
});

test('executeTransition — a payload can name a whole bound value', async () => {
  store.insertResource('testresources', { id: 'res-1', status: 'open' });
  const result = await connect(connecting({ schema: { type: 'object' }, payload: '$connection' }), answering({ url: 'wss://x' }));
  assert.deepStrictEqual(result.result, { url: 'wss://x' });
});

// =============================================================================
// The caller's other fields — those a scheme's x-caller names beyond id and
// roles — reach guards and steps
// =============================================================================

test('executeTransition — a guard and a step read a caller field x-caller names', async () => {
  store.insertResource('testresources', { id: 'res-team-1', status: 'open', team: 'north' });
  const machine = makeMachine([{
    id: 'close',
    transition: { from: 'open', to: 'closed' },
    guards: [{ conditions: ['callerOnTeam'] }],
    steps: [{ set: { field: 'closedByTeams', value: '$caller.teams' } }],
  }]);
  const stateMachine = { ...makeStateMachine(), guards: [{ id: 'callerOnTeam', condition: 'object.team in caller.teams' }] };
  const run = (id, teams) => executeTransition({
    store, instance, resourceName: 'testresources', resourceId: id, trigger: 'close',
    callerId: 'worker-1', callerRoles: [ROLES.CASE_WORKER], caller: { id: 'worker-1', teams },
    stateMachine, machine,
  });

  assert.strictEqual((await run('res-team-1', ['south'])).status, 409);
  assert.strictEqual((await run('res-team-1', ['north'])).success, true);
  assert.deepStrictEqual(store.findById('testresources', 'res-team-1').closedByTeams, ['north']);
});

test('the action handler passes the caller\'s other fields on', async () => {
  const { createTransitionHandler } = await import('../../src/handlers/transition-handler.js');
  const { identify } = await import('../../src/auth-context.js');
  store.insertResource('testresources', { id: 'res-team-2', status: 'open', team: 'north' });
  const machine = makeMachine([{
    id: 'close',
    transition: { from: 'open', to: 'closed' },
    guards: [{ conditions: ['callerOnTeam'] }],
    steps: [],
  }]);
  const stateMachine = { ...makeStateMachine(), guards: [{ id: 'callerOnTeam', condition: 'object.team in caller.teams' }] };
  const handler = createTransitionHandler('testresources', stateMachine, 'close', 'id', [], machine, { store, instance });
  const request = identify(new Request('http://localhost/test/testresources/res-team-2/close', { method: 'POST' }),
    { id: 'worker-1', roles: [ROLES.CASE_WORKER], teams: ['north'] });

  const response = await handler(request, { params: { id: 'res-team-2' } });
  assert.strictEqual(response.status, 200, await response.clone().text());
  assert.strictEqual(store.findById('testresources', 'res-team-2').status, 'closed');
});
