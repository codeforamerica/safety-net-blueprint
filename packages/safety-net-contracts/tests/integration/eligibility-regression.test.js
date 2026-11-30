/**
 * Eligibility Domain State Machine Regression Tests
 *
 * Covers the Determination and Decision lifecycle: creation via event injection,
 * direct transitions, guard enforcement, and the cross-domain flows that
 * complete a Determination.
 *
 * Run with: npm run test:integration
 */

import assert from 'assert';
import { BASE_URL, fetch, caller, injectEvent, createTestRunner, clearHttpStubs, registerHttpStub } from '@codeforamerica/blueprint-mock-server/test-utils';
import { ROLES } from '../roles.js';

const { test, section, results } = createTestRunner();

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

const SYSTEM = caller('system-1', ROLES.SYSTEM);
const CASEWORKER = caller('worker-1', ROLES.CASE_WORKER);

const DETERMINATIONS = '/eligibility/determinations';
const SERVICE_CALLS = '/data-exchange/service-calls';

// A real application, since the mock creates nothing under one that isn't there.
async function newApplication() {
  const res = await fetch(`${BASE_URL}/intake/applications`, {
    method: 'POST',
    body: { programsAppliedFor: ['snap'], channel: 'online' },
  });
  return (await res.json()).id;
}

// A SNAP Decision's expedited screening calls the eligibility adapter, which the
// mock answers only with an HTTP stub; each SNAP member's Decision makes one call.
async function stubExpeditedScreening() {
  await registerHttpStub({ match: { method: 'POST', url: '/evaluate/expedited-screening' } });
}

async function createApplicationMember(appId, programs = []) {
  return fetch(`${BASE_URL}/intake/applications/${appId}/members`, {
    method: 'POST',
    body: { roles: ['primary_applicant'], programsAppliedFor: programs },
  });
}

// ---------------------------------------------------------------------------
// Read endpoints
// ---------------------------------------------------------------------------

async function testQueryEndpoints() {
  section('Eligibility — query endpoints');

  await test('GET /eligibility/determinations returns 200', async () => {
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.items), 'items should be an array');
  });

  await test('GET /eligibility/determinations/{id}/decisions returns 200', async () => {
    const appId = await newApplication();
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);
    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    assert.ok(dets.length > 0, 'Determination should exist for query test');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${dets[0].id}/decisions`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.items), 'items should be an array');
  });
}

// ---------------------------------------------------------------------------
// Determination — created by intake.application.submitted event
// ---------------------------------------------------------------------------

async function testDeterminationCreation() {
  section('Determination — created on intake.application.submitted');

  const appId = await newApplication();

  await test('intake.application.submitted → Determination created with status in_progress', async () => {
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    const res = await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`);
    assert.strictEqual(res.status, 200);
    const { items } = await res.json();
    assert.ok(items.length > 0, 'Determination should be created');
    assert.strictEqual(items[0].status, 'in_progress');
    assert.strictEqual(items[0].applicationId, appId);
  });

  await test('intake.application.submitted → one Decision created per program', async () => {
    const appId2 = await newApplication();
    await stubExpeditedScreening();
    await createApplicationMember(appId2, ['snap']);
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId2);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId2}`)).json();
    assert.ok(dets.length > 0, 'Determination should exist');
    const detId = dets[0].id;

    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions`);
    assert.strictEqual(res.status, 200);
    const { items: decisions } = await res.json();
    assert.ok(decisions.length > 0, 'at least one Decision should be created');
    const snapDecision = decisions.find(d => d.program === 'snap');
    assert.ok(snapDecision, 'SNAP Decision should be created');
    assert.strictEqual(snapDecision.status, 'pending');
  });

  await test('Medicaid submission creates a Medicaid Decision', async () => {
    const appId3 = await newApplication();
    await createApplicationMember(appId3, ['medicaid']);
    await injectEvent('intake.application.submitted', { programs: ['medicaid'] }, appId3);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId3}`)).json();
    assert.ok(dets.length > 0, 'Determination should exist');
    const detId = dets[0].id;

    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions`)).json();
    const medicaidDecision = decisions.find(d => d.program === 'medicaid');
    assert.ok(medicaidDecision, 'Medicaid Decision should be created');
    assert.strictEqual(medicaidDecision.status, 'pending');
  });
}

// ---------------------------------------------------------------------------
// Determination — direct transitions
// ---------------------------------------------------------------------------

async function testDeterminationTransitions() {
  section('Determination — transitions');

  async function createDetermination(programs = ['snap']) {
    const appId = await newApplication();
    await injectEvent('intake.application.submitted', { programs }, appId);
    const { items } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    assert.ok(items.length > 0, 'Determination should exist');
    return items[0];
  }

  await test('flag-expedited (in_progress, no state change) — sets expeditedFlagged', async () => {
    const det = await createDetermination(['snap']);
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/flag-expedited`, {
      method: 'POST', headers: SYSTEM,
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'in_progress');
    assert.strictEqual(data.expeditedFlagged, true);
  });

  await test('flag-expedited by caseworker → 403 FORBIDDEN (system only)', async () => {
    const det = await createDetermination(['snap']);
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/flag-expedited`, {
      method: 'POST', headers: CASEWORKER,
    });
    assert.strictEqual(res.status, 403);
  });

  await test('complete (in_progress → completed)', async () => {
    const det = await createDetermination(['snap']);
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/complete`, {
      method: 'POST', headers: SYSTEM,
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'completed');
  });

  await test('complete by caseworker → 403 FORBIDDEN (system only)', async () => {
    const det = await createDetermination(['snap']);
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/complete`, {
      method: 'POST', headers: CASEWORKER,
    });
    assert.strictEqual(res.status, 403);
  });

  await test('complete already-completed → 409 CONFLICT', async () => {
    const det = await createDetermination(['snap']);
    await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/complete`, { method: 'POST', headers: SYSTEM });
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/complete`, { method: 'POST', headers: SYSTEM });
    assert.strictEqual(res.status, 409);
  });

  await test('withdraw (in_progress → withdrawn)', async () => {
    const det = await createDetermination(['snap']);
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/withdraw`, {
      method: 'POST', headers: SYSTEM,
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'withdrawn');
  });
}

// ---------------------------------------------------------------------------
// Decision — direct transitions
// ---------------------------------------------------------------------------

async function testDecisionTransitions() {
  section('Decision — transitions');

  async function createDecision(program = 'snap') {
    const appId = await newApplication();
    if (program === 'snap') await stubExpeditedScreening();
    await createApplicationMember(appId, [program]);
    await injectEvent('intake.application.submitted', { programs: [program] }, appId);
    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    assert.ok(dets.length > 0, 'Determination should exist');
    const detId = dets[0].id;
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions`)).json();
    assert.ok(decisions.length > 0, 'Decision should exist');
    return { decision: decisions[0], detId };
  }

  await test('approve (pending → approved) — sets decidedAt and path', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM,
      body: { path: 'auto' },
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'approved');
    assert.strictEqual(data.path, 'auto');
    assert.ok(data.decidedAt, 'decidedAt should be set');
  });

  await test('approve by caseworker → 403 FORBIDDEN (system only)', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: CASEWORKER,
      body: { path: 'auto' },
    });
    assert.strictEqual(res.status, 403);
  });

  await test('approve without path → 422 (requestBody validation)', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM,
      body: {},
    });
    assert.strictEqual(res.status, 422);
  });

  await test('deny (pending → denied) — sets decidedAt, path, and denialReasonCode', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/deny`, {
      method: 'POST', headers: SYSTEM,
      body: { path: 'auto', denialReasonCode: 'EXCEEDS_INCOME' },
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'denied');
    assert.strictEqual(data.denialReasonCode, 'EXCEEDS_INCOME');
    assert.ok(data.decidedAt, 'decidedAt should be set');
  });

  await test('deny without denialReasonCode → 422 (requestBody validation)', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/deny`, {
      method: 'POST', headers: SYSTEM,
      body: { path: 'auto' },
    });
    assert.strictEqual(res.status, 422);
  });

  await test('mark-ineligible (pending → ineligible) — sets denialReasonCode', async () => {
    const { decision, detId } = await createDecision('snap');
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/mark-ineligible`, {
      method: 'POST', headers: SYSTEM,
      body: { path: 'auto', denialReasonCode: 'CITIZENSHIP_BAR' },
    });
    assert.strictEqual(res.status, 200, `expected 200, got ${res.status}`);
    const data = await res.json();
    assert.strictEqual(data.status, 'ineligible');
    assert.strictEqual(data.denialReasonCode, 'CITIZENSHIP_BAR');
  });

  await test('approve already-approved → 409 CONFLICT', async () => {
    const { decision, detId } = await createDecision('snap');
    await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM, body: { path: 'auto' },
    });
    const res = await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM, body: { path: 'auto' },
    });
    assert.strictEqual(res.status, 409);
  });
}

// ---------------------------------------------------------------------------
// Medicaid — service calls created via initiateMedicaidDataExchange
// ---------------------------------------------------------------------------

async function testMedicaidServiceCalls() {
  section('Medicaid — data exchange service calls created on Decision');

  await test('Medicaid submission creates three data-exchange service calls (fdsh_fti, fdsh_medicare and fdsh_vci)', async () => {
    const appId = await newApplication();
    await createApplicationMember(appId, ['medicaid']);
    await injectEvent('intake.application.submitted', { programs: ['medicaid'] }, appId);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    assert.ok(dets.length > 0, 'Determination should exist');
    const detId = dets[0].id;
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions`)).json();
    const decision = decisions.find(d => d.program === 'medicaid');
    assert.ok(decision, 'Medicaid Decision should exist');

    const { items: calls } = await (await fetch(`${BASE_URL}${SERVICE_CALLS}?limit=100`)).json();
    const decisionCalls = calls.filter(c => c.metadata?.eligibility?.decisionId === decision.id);
    assert.strictEqual(decisionCalls.length, 3, 'should create exactly three service calls for Medicaid Decision');
    assert.ok(decisionCalls.find(c => c.serviceType === 'fdsh_fti'), 'fdsh_fti service call should be created');
    assert.ok(decisionCalls.find(c => c.serviceType === 'fdsh_medicare'), 'fdsh_medicare service call should be created');
    assert.ok(decisionCalls.find(c => c.serviceType === 'fdsh_vci'), 'fdsh_vci service call should be created');
  });

  await test('SNAP submission does not create data-exchange service calls', async () => {
    const appId = await newApplication();
    await stubExpeditedScreening();
    await createApplicationMember(appId, ['snap']);
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const detId = dets[0].id;
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${detId}/decisions`)).json();
    const decision = decisions[0];

    const { items: calls } = await (await fetch(`${BASE_URL}${SERVICE_CALLS}?limit=100`)).json();
    const decisionCalls = calls.filter(c => c.metadata?.eligibility?.decisionId === decision.id);
    assert.strictEqual(decisionCalls.length, 0, 'SNAP Decision should not create data-exchange service calls');
  });
}

// ---------------------------------------------------------------------------
// SNAP expedited screening — HTTP stub intercept
// ---------------------------------------------------------------------------

async function testSnapExpeditedScreeningStub() {
  section('SNAP expedited screening — HTTP stub intercept');

  await test('HTTP stub for the adapter at POST /evaluate/expedited-screening is consumed when SNAP Decision is created', async () => {
    await clearHttpStubs();

    // Stubbed where the adapter contract declares it
    const stubRes = await fetch(`${BASE_URL}/mock/stubs/http`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match: { method: 'POST', url: '/evaluate/expedited-screening' } }),
    });
    assert.strictEqual(stubRes.status, 201, 'stub registration should return 201');
    const stub = await stubRes.json();
    assert.ok(stub.id, 'stub should have an id');

    // Submit SNAP application — triggers Decision creation → eligibility.decision.created →
    // evaluateSnapExpedited → the adapter's POST /evaluate/expedited-screening → stub intercepts
    const appId = await newApplication();
    await createApplicationMember(appId, ['snap']);
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    // Stub should be consumed
    const listRes = await fetch(`${BASE_URL}/mock/stubs/http`);
    assert.strictEqual(listRes.status, 200);
    const { items } = await listRes.json();
    const remaining = items.filter(s => s.id === stub.id);
    assert.strictEqual(remaining.length, 0, 'HTTP stub should be consumed by evaluateSnapExpedited');
  });
}

// ---------------------------------------------------------------------------
// Cross-domain write-back — emit subject routes to application, not determination
// ---------------------------------------------------------------------------

async function testCrossDomainWriteBack() {
  section('Cross-domain write-back — emit subject correctness');

  await test('flag-expedited on Determination sets isExpedited on the intake Application', async () => {
    // Submit a real application through intake so the Determination is created
    // by the state machine (not a synthetic inject), exercising the full emit path.
    const appRes = await fetch(`${BASE_URL}/intake/applications`, {
      method: 'POST',
      body: { programsAppliedFor: ['snap'], channel: 'online' },
    });
    assert.strictEqual(appRes.status, 201, 'application creation should return 201');
    const app = await appRes.json();
    const appId = app.id;

    // Submit the application to trigger Determination creation via the state machine
    await fetch(`${BASE_URL}/intake/applications/${appId}/submit`, {
      method: 'POST',
      headers: caller('applicant-1', ROLES.APPLICANT),
    });

    // Get the Determination created by the submission flow
    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    assert.ok(dets.length > 0, 'Determination should be created by submission flow');
    const det = dets[0];

    // Call flag-expedited on the Determination as system
    const flagRes = await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/flag-expedited`, {
      method: 'POST', headers: SYSTEM,
    });
    assert.strictEqual(flagRes.status, 200, `flag-expedited should return 200, got ${flagRes.status}`);

    // The eligibility state machine emits eligibility.determination.expedited with
    // subject: $object.applicationId. The intake state machine subscribes and PATCHes
    // the application. Assert the write-back landed on the correct application.
    const updatedApp = await (await fetch(`${BASE_URL}/intake/applications/${appId}`)).json();
    assert.strictEqual(updatedApp.isExpedited, true, 'isExpedited should be set on the application by cross-domain write-back');
  });

  await test('determination_completed on Determination closes the intake Application', async () => {
    const appRes = await fetch(`${BASE_URL}/intake/applications`, {
      method: 'POST',
      body: { programsAppliedFor: ['snap'], channel: 'online' },
    });
    const app = await appRes.json();
    const appId = app.id;

    // Add a member so a SNAP Decision is created on submission
    await stubExpeditedScreening();
    await createApplicationMember(appId, ['snap']);

    await fetch(`${BASE_URL}/intake/applications/${appId}/submit`, {
      method: 'POST',
      headers: caller('applicant-1', ROLES.APPLICANT),
    });

    // Move application to under_review so it can be closed (system-only transition)
    await fetch(`${BASE_URL}/intake/applications/${appId}/open`, {
      method: 'POST', headers: SYSTEM,
    });

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const det = dets[0];
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions`)).json();
    const decision = decisions[0];

    // Approve the Decision — triggers determination completion → determination_completed event
    await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM, body: { path: 'auto' },
    });

    // determination_completed emits with subject: $object.applicationId; intake closes the application
    const updatedApp = await (await fetch(`${BASE_URL}/intake/applications/${appId}`)).json();
    assert.strictEqual(updatedApp.status, 'closed', 'application should be closed by cross-domain determination_completed write-back');
  });
}

// ---------------------------------------------------------------------------
// Determination completes when all Decisions are resolved
// ---------------------------------------------------------------------------

async function testDeterminationCompletion() {
  section('Determination — completes when all Decisions resolved');

  await test('eligibility.decision.completed with no pending Decisions → Determination completes', async () => {
    const appId = await newApplication();
    await stubExpeditedScreening();
    await createApplicationMember(appId, ['snap']);
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const det = dets[0];
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions`)).json();
    const decision = decisions[0];

    // Approve the only Decision — this emits decision_completed
    await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions/${decision.id}/approve`, {
      method: 'POST', headers: SYSTEM, body: { path: 'auto' },
    });

    // decision_completed subscription checks for pending Decisions; finding none, completes the Determination
    const updated = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}`)).json();
    assert.strictEqual(updated.status, 'completed', 'Determination should complete when all Decisions are resolved');
  });

  await test('second Decision still pending — Determination stays in_progress', async () => {
    const appId = await newApplication();
    await stubExpeditedScreening();
    await createApplicationMember(appId, ['snap', 'medicaid']);
    await injectEvent('intake.application.submitted', { programs: ['snap', 'medicaid'] }, appId);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const det = dets[0];
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions`)).json();
    assert.ok(decisions.length >= 2, 'should have at least 2 Decisions');

    // Approve only the SNAP Decision
    const snapDecision = decisions.find(d => d.program === 'snap');
    assert.ok(snapDecision, 'SNAP Decision should exist');
    await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}/decisions/${snapDecision.id}/approve`, {
      method: 'POST', headers: SYSTEM, body: { path: 'auto' },
    });

    // Medicaid Decision still pending — Determination should not complete
    const updated = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}`)).json();
    assert.strictEqual(updated.status, 'in_progress', 'Determination should remain in_progress while a Decision is pending');
  });
}

// ---------------------------------------------------------------------------
// Application withdrawn → Determination withdrawn
// ---------------------------------------------------------------------------

async function testWithdrawal() {
  section('Determination — withdrawn on application.withdrawn');

  await test('intake.application.withdrawn → Determination withdrawn', async () => {
    const appId = await newApplication();
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const det = dets[0];

    await injectEvent('intake.application.withdrawn', {}, appId);

    const updated = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${det.id}`)).json();
    assert.strictEqual(updated.status, 'withdrawn', 'Determination should be withdrawn');
  });

  await test('intake.application.withdrawn for unknown applicationId — no error', async () => {
    const res = await injectEvent('intake.application.withdrawn', {}, 'nonexistent-app-id');
    assert.ok(res.status < 500, 'should not throw a server error for unknown application');
  });
}

// ---------------------------------------------------------------------------
// Medicaid ex parte — triggered by data-exchange.call.completed
// ---------------------------------------------------------------------------

async function testMedicaidExParteEvaluation() {
  section('Medicaid ex parte — triggered by data-exchange.call.completed');

  await test('data-exchange.call.completed with no pending service calls triggers medicaid-ex-parte adapter call', async () => {
    await clearHttpStubs();

    // Intercept both data-exchange service call creates so the DB has no pending calls.
    // With $pendingCall == null the evaluateMedicaidExParte guard passes when the event fires.
    await registerHttpStub({ match: { method: 'POST', url: '/data-exchange/service-calls' } });
    await registerHttpStub({ match: { method: 'POST', url: '/data-exchange/service-calls' } });

    // Register the ex parte adapter stub
    await registerHttpStub({ match: { method: 'POST', url: '/evaluate/medicaid-ex-parte' } });

    const appId = await newApplication();
    await createApplicationMember(appId, ['medicaid']);
    await injectEvent('intake.application.submitted', { programs: ['medicaid'] }, appId);

    // Get the Medicaid Decision ID
    const { items: dets } = await (await fetch(`${BASE_URL}${DETERMINATIONS}?applicationId=${appId}`)).json();
    const { items: decisions } = await (await fetch(`${BASE_URL}${DETERMINATIONS}/${dets[0].id}/decisions`)).json();
    const decision = decisions[0];

    // Fire data-exchange.call.completed — no pending service calls in DB, guard passes
    await injectEvent('data-exchange.call.completed', { decisionId: decision.id, result: 'conclusive' }, `sc-${Date.now()}`);

    // ex parte stub should be consumed
    const { items } = await (await fetch(`${BASE_URL}/mock/stubs/http`)).json();
    assert.strictEqual(items.length, 0, 'medicaid-ex-parte HTTP stub should be consumed by evaluateMedicaidExParte');
  });
}

// ---------------------------------------------------------------------------
// Final determination — triggered by intake.application.review_completed
// ---------------------------------------------------------------------------

async function testFinalDetermination() {
  section('Final determination — triggered by review_completed');

  await test('intake.application.review_completed triggers evaluate/determination for each pending Decision', async () => {
    await clearHttpStubs();

    const appId = await newApplication();

    // Stub out the expedited screening call triggered when the SNAP Decision is created
    await registerHttpStub({ match: { method: 'POST', url: '/evaluate/expedited-screening' } });

    await createApplicationMember(appId, ['snap']);
    await injectEvent('intake.application.submitted', { programs: ['snap'] }, appId);

    // Register HTTP stub for the final determination adapter call
    await registerHttpStub({ match: { method: 'POST', url: '/evaluate/determination' } });

    await injectEvent('intake.application.review_completed', {}, appId);

    // All stubs consumed: expedited screening during submission, evaluate/determination during review
    const { items } = await (await fetch(`${BASE_URL}/mock/stubs/http`)).json();
    assert.strictEqual(items.length, 0, 'all adapter stubs should be consumed');
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function runTests() {
  console.log('Eligibility Domain Regression Tests\n');
  console.log('='.repeat(60));

  await fetch(`${BASE_URL}/mock/reset`, { method: 'POST' });

  try {
    await testQueryEndpoints();
    await testDeterminationCreation();
    await testDeterminationTransitions();
    await testDecisionTransitions();
    await testMedicaidServiceCalls();
    await testSnapExpeditedScreeningStub();
    await testMedicaidExParteEvaluation();
    await testFinalDetermination();
    await testDeterminationCompletion();
    await testWithdrawal();
    await testCrossDomainWriteBack();
  } finally {
  }

  const { passed, failed } = results();
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);

  if (failed > 0) {
    console.log('\n❌ Eligibility regression tests FAILED\n');
    process.exit(1);
  } else {
    console.log('\n✓ All eligibility regression tests passed\n');
  }
}

runTests().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
