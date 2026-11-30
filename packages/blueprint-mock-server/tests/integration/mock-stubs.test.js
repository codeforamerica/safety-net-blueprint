/**
 * Integration tests for mock stub registry and inter-domain event simulation.
 *
 * Tests the full chain: register a stub → inject trigger event → verify stub
 * was consumed and response event was stored. Also tests /mock/stubs/events CRUD and
 * fallback behavior when no stub is registered.
 *
 * Run with: npm run test:integration
 */

import { BASE_URL, fetch, caller, injectEvent, clearStubs } from './helpers.js';
import { ROLES } from '../roles.js';

/** Create a workflow task; it asks for its creation-deadline timer. */
async function createTask(name) {
  const res = await fetch(`${BASE_URL}/workflow/tasks`, {
    method: 'POST', headers: caller('worker-aaa', ROLES.CASE_WORKER), body: { name, programType: 'snap' },
  });
  assert(res.status === 201, `create task → expected 201, got ${res.status}`);
  return (await res.json()).id;
}

// =============================================================================
// /mock/stubs/events CRUD
// =============================================================================

async function testStubCrud() {
  console.log('\n--- /mock/stubs/events CRUD ---');
  await clearStubs();

  // POST — register a stub
  const postRes = await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {
      on: 'data-exchange.external_service_call.created',
      response: { type: 'data-exchange.call.completed', data: { result: 'conclusive' } }
    }
  });
  assert(postRes.status === 201, `POST /mock/stubs/events → expected 201, got ${postRes.status}`);
  const stub = await postRes.json();
  assert(stub.id, 'stub should have an id');
  assert(stub.id.startsWith('external_service_call.created-'), `unexpected id format: ${stub.id}`);
  console.log('  ✓ POST /mock/stubs/events registers a stub with human-readable ID');

  // GET — list stubs
  const getRes = await fetch(`${BASE_URL}/mock/stubs/events`);
  assert(getRes.status === 200, `GET /mock/stubs/events → expected 200, got ${getRes.status}`);
  const list = await getRes.json();
  assert(list.total === 1, `expected 1 stub, got ${list.total}`);
  assert(list.items.length === 1);
  console.log('  ✓ GET /mock/stubs/events lists registered stubs');

  // Register a second stub
  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: { on: 'data-exchange.external_service_call.created', response: { type: 'data-exchange.call.completed', data: { result: 'inconclusive' } } }
  });

  // DELETE /:id — remove a specific stub
  const delOneRes = await fetch(`${BASE_URL}/mock/stubs/events/${stub.id}`, { method: 'DELETE' });
  assert(delOneRes.status === 204, `DELETE /mock/stubs/events/:id → expected 204, got ${delOneRes.status}`);
  const afterDel = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(afterDel.total === 1, 'one stub should remain after targeted delete');
  console.log('  ✓ DELETE /mock/stubs/events/:id removes a specific stub');

  // DELETE all
  const delAllRes = await fetch(`${BASE_URL}/mock/stubs/events`, { method: 'DELETE' });
  assert(delAllRes.status === 204, `DELETE /mock/stubs/events → expected 204, got ${delAllRes.status}`);
  const afterClear = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(afterClear.total === 0, 'all stubs should be cleared');
  console.log('  ✓ DELETE /mock/stubs/events clears all stubs');

  // 422 on missing required fields
  const badRes = await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {}  // missing on
  });
  assert(badRes.status === 422, `invalid stub → expected 422, got ${badRes.status}`);
  console.log('  ✓ POST /mock/stubs/events returns 422 for invalid stub');

  // 404 on unknown stub ID
  const notFoundRes = await fetch(`${BASE_URL}/mock/stubs/events/nonexistent-id`, { method: 'DELETE' });
  assert(notFoundRes.status === 404, `unknown stub → expected 404, got ${notFoundRes.status}`);
  console.log('  ✓ DELETE /mock/stubs/events/:id returns 404 for unknown stub');
}

// =============================================================================
// Stub consumed when trigger event fires
// =============================================================================

async function testStubConsumedOnEvent() {
  console.log('\n--- Stub consumed by trigger event ---');
  await clearStubs();

  // Register stub — only the delta from the trigger event is needed.
  // subject and trigger data fields are echoed automatically.
  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {
      on: 'data-exchange.external_service_call.created',
      response: {
        type: 'data-exchange.call.completed',
        data: { result: 'inconclusive' }
      }
    }
  });

  const before = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(before.total === 1, 'stub should be registered');

  // Inject the trigger event — stub engine fires the response synchronously
  const injectRes = await injectEvent('data-exchange.external_service_call.created', { serviceType: 'fdsh_ssa' }, 'sc-001');
  assert(injectRes.status === 201, `inject → expected 201, got ${injectRes.status}`);

  // Stub should now be consumed
  const after = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(after.total === 0, 'stub should be consumed after trigger event fires');
  console.log('  ✓ Stub is consumed when matching trigger event fires');
}

// =============================================================================
// FIFO — two stubs consumed in order
// =============================================================================

async function testStubFifo() {
  console.log('\n--- Stub FIFO ordering ---');
  await clearStubs();

  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: { on: 'data-exchange.external_service_call.created', response: { type: 'data-exchange.call.completed', data: { result: 'conclusive' } } }
  });
  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: { on: 'data-exchange.external_service_call.created', response: { type: 'data-exchange.call.completed', data: { result: 'inconclusive' } } }
  });

  assert((await (await fetch(`${BASE_URL}/mock/stubs/events`)).json()).total === 2, 'two stubs registered');

  // First injection consumes first stub
  await injectEvent('data-exchange.external_service_call.created', {}, 'sc-001');
  const after1 = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(after1.total === 1, 'one stub should remain after first event');

  // Second injection consumes second stub
  await injectEvent('data-exchange.external_service_call.created', {}, 'sc-002');
  const after2 = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(after2.total === 0, 'no stubs should remain after second event');

  console.log('  ✓ Stubs are consumed in registration order (FIFO)');
}

// =============================================================================
// No stub — event fires without error, nothing consumed
// =============================================================================

async function testNoStubNoError() {
  console.log('\n--- No stub registered ---');
  await clearStubs();

  // No stub registered — event fires cleanly, service call stays pending
  const injectRes = await injectEvent('data-exchange.external_service_call.created', { serviceType: 'save' }, 'sc-003');
  assert(injectRes.status === 201, `inject → expected 201, got ${injectRes.status}`);

  // Stub count should still be 0
  const stubs = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(stubs.total === 0, 'stub count should remain 0');
  console.log('  ✓ Event fires without error when no stub registered');
}

// =============================================================================
// Timer stub — platform.timer.requested fires callback event
// =============================================================================

async function testTimerStub() {
  console.log('\n--- Timer stub ---');
  await clearStubs();

  // Register a timer stub — no response needed, callback comes from the event
  const postRes = await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {
      on: 'platform.timer.requested',
      match: { 'data.callback.event': 'workflow.task.creation_deadline' }
    }
  });
  assert(postRes.status === 201, `POST timer stub → expected 201, got ${postRes.status}`);

  const stub = await postRes.json();
  assert(stub.id, 'stub should have an id');
  assert(stub.response === undefined, 'timer stub should have no response field');

  // Creating a task asks for its creation-deadline timer; the stub answers it
  // as it happens. A real task, so the callback's escalation finds it.
  const subjectId = await createTask('Timer stub test');

  // Stub should be consumed
  const after = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(after.total === 0, 'timer stub should be consumed after trigger event fires');
  console.log('  ✓ Timer stub consumed when platform.timer.requested fires');

  // The callback event (workflow.task.creation_deadline) should have been emitted
  const eventsRes = await fetch(`${BASE_URL}/platform/events?subject=${subjectId}`);
  const events = await eventsRes.json();
  const callbackEvent = events.items?.find(e =>
    e.type?.includes('workflow.task.creation_deadline') && e.subject === subjectId
  );
  assert(callbackEvent, 'workflow.task.creation_deadline callback event should have been emitted');
  assert.strictEqual(callbackEvent.data?.timerId, `workflow.creation_deadline.${subjectId}`);
  assert.strictEqual(callbackEvent.source, '/scheduler');
  console.log('  ✓ Timer callback event (workflow.task.creation_deadline) emitted with timerId');

  await clearStubs();
}

// =============================================================================
// field match filter — stub not consumed when match criteria miss
// =============================================================================

async function testMatchFilter() {
  console.log('\n--- Stub match field filtering ---');
  await clearStubs();

  // Register stub that only matches fdsh_ssa calls
  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {
      on: 'data-exchange.external_service_call.created',
      match: { 'data.serviceType': 'fdsh_ssa' },
      response: { type: 'data-exchange.call.completed', data: { result: 'inconclusive' } }
    }
  });

  // Inject with non-matching serviceType — stub should NOT be consumed
  await injectEvent('data-exchange.external_service_call.created', { serviceType: 'save' }, 'sc-004');
  const after = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(after.total === 1, 'stub should not be consumed when match criteria do not match');
  console.log('  ✓ Stub with match filter not consumed when criteria miss');

  // Inject with matching serviceType — stub should be consumed
  await injectEvent('data-exchange.external_service_call.created', { serviceType: 'fdsh_ssa' }, 'sc-005');
  const afterMatch = await (await fetch(`${BASE_URL}/mock/stubs/events`)).json();
  assert(afterMatch.total === 0, 'stub should be consumed when match criteria satisfied');
  console.log('  ✓ Stub with match filter consumed when criteria satisfied');

  await clearStubs();
}

// =============================================================================
// causationid — stub-fired events are correlated to the triggering event
// =============================================================================

async function testStubResponseCausationid() {
  console.log('\n--- Stub response carries causationid ---');
  await clearStubs();

  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: {
      on: 'data-exchange.external_service_call.created',
      response: { type: 'data-exchange.call.completed', data: { result: 'conclusive' } }
    }
  });

  const injectRes = await injectEvent('data-exchange.external_service_call.created', { serviceType: 'fdsh_ssa' }, 'sc-causation-1');
  assert(injectRes.status === 201, `inject → expected 201, got ${injectRes.status}`);
  const trigger = await injectRes.json();
  assert(trigger.id, 'injected trigger event should have an id');

  // The fired response event must be retrievable by the trigger's id via ?causationid=
  const eventsRes = await fetch(`${BASE_URL}/platform/events?type=data-exchange.call.completed&causationid=${trigger.id}`);
  const events = await eventsRes.json();
  assert.strictEqual(events.items?.length, 1, `expected exactly 1 event for causationid=${trigger.id}, got ${events.items?.length}`);
  const fired = events.items[0];
  assert.strictEqual(fired.subject, 'sc-causation-1', 'filtered event should be the stub response for the trigger subject');
  assert.strictEqual(fired.causationid, trigger.id, 'response event causationid should be the trigger event id');
  console.log('  ✓ GET /platform/events?causationid=<trigger id> returns the stub response event');

  // A causationid that no event references must not match anything
  const noneRes = await fetch(`${BASE_URL}/platform/events?causationid=00000000-0000-0000-0000-000000000000`);
  const none = await noneRes.json();
  assert.strictEqual(none.items?.length, 0, 'unknown causationid should match no events');
  console.log('  ✓ Unknown causationid returns no events');
}

async function testTimerStubCausationid() {
  console.log('\n--- Timer callback carries causationid ---');
  await clearStubs();

  // The timer first, then a stub naming it: a stub fires the oldest matching
  // timer waiting as soon as it's registered, and one an earlier test left
  // would be fired instead. A real task asks for the timer, so the callback's
  // escalation finds it.
  const subjectId = await createTask('Timer causation test');
  const timerId = `workflow.creation_deadline.${subjectId}`;
  const requested = await (await fetch(`${BASE_URL}/platform/events?type=platform.timer.requested&subject=${subjectId}`)).json();
  const trigger = requested.items?.find(e => e.data?.timerId === timerId);
  assert(trigger, `creating the task should request ${timerId}`);

  await fetch(`${BASE_URL}/mock/stubs/events`, {
    method: 'POST',
    body: { on: 'platform.timer.requested', match: { 'data.timerId': timerId } }
  });

  const eventsRes = await fetch(`${BASE_URL}/platform/events?causationid=${trigger.id}`);
  const events = await eventsRes.json();
  assert.strictEqual(events.items?.length, 1, `expected exactly 1 event for causationid=${trigger.id}, got ${events.items?.length}`);
  const callbackEvent = events.items[0];
  assert.strictEqual(callbackEvent.type, 'workflow.task.creation_deadline', 'filtered event should be the timer callback');
  assert.strictEqual(callbackEvent.subject, subjectId, 'timer callback should keep the trigger subject');
  assert.strictEqual(callbackEvent.causationid, trigger.id, 'timer callback causationid should be the platform.timer.requested event id');
  console.log('  ✓ GET /platform/events?causationid=<timer.requested id> returns the timer callback event');

  await clearStubs();
}

// =============================================================================
// Test runner
// =============================================================================

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}
assert.strictEqual = (actual, expected, message) => {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message || `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
  }
};

async function run() {
  console.log('\n' + '='.repeat(70));
  console.log('Mock Stubs Integration Tests');
  console.log('='.repeat(70));

  await fetch(`${BASE_URL}/mock/reset`, { method: 'POST' });

  const suites = [
    testStubCrud,
    testStubConsumedOnEvent,
    testStubFifo,
    testNoStubNoError,
    testMatchFilter,
    testTimerStub,
    testStubResponseCausationid,
    testTimerStubCausationid,
  ];

  let passed = 0;
  let failed = 0;

  for (const suite of suites) {
    try {
      await suite();
      passed++;
    } catch (err) {
      failed++;
      console.error(`\n  ✗ ${suite.name}: ${err.message}`);
    }
  }

  await clearStubs();

  console.log('\n' + '='.repeat(70));
  console.log(`Mock Stubs: ${passed} passed, ${failed} failed`);
  console.log('='.repeat(70));

  if (failed > 0) process.exit(1);
  console.log('\n✓ All mock stubs integration tests passed!\n');
}

run().catch((err) => {
  console.error('Integration test error:', err);
  process.exit(1);
});
