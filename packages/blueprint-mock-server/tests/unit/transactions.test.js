/**
 * A client's write to a domain waits for the transactions open on it
 * (transaction.js). Shown with an interview in the harness: each change to an
 * income starts a reaction that re-checks the interview's flags and calls its
 * processSuggestions action. Completing the interview while those reactions
 * were still running let one record the completion in its undo log, fail
 * with 409 on the completed interview, and roll the interview back to
 * in_progress.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createMockServer } from '../../src/server.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const contracts = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
// Rosa's application and two of her incomes, seeded in the harness.
const APPLICATION = '/intake/applications/11111111-1111-4111-8111-111111111111';
const WAGES = `${APPLICATION}/incomes/11111111-1111-4111-8111-200000000001`;
const TIPS = `${APPLICATION}/incomes/11111111-1111-4111-8111-200000000002`;

const CALLER = { 'content-type': 'application/json', 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker' };
const send = async (mock, method, path, body) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, { method, headers: CALLER, body: body && JSON.stringify(body) }));
  return { status: response.status, body: await response.json().catch(() => null) };
};

test('completing an interview while its income reactions run keeps it completed', async () => {
  const { log, warn, error } = console;
  const errors = [];
  console.log = () => {}; console.warn = () => {};
  console.error = (...args) => errors.push(args.join(' '));
  try {
    const mock = await createMockServer({ contracts, seed: true });
    const interview = (await send(mock, 'POST', `${APPLICATION}/interviews`, { scheduledFor: '2026-10-30' })).body;
    const path = `${APPLICATION}/interviews/${interview.id}`;
    assert.strictEqual((await send(mock, 'POST', `${path}/start`, {})).status, 200);

    for (const [income, amount] of [[WAGES, 320], [TIPS, 150], [WAGES, 330], [TIPS, 160]]) {
      assert.strictEqual((await send(mock, 'PATCH', income, { amount })).status, 200);
    }
    const completed = await send(mock, 'POST', `${path}/complete`, {});
    assert.strictEqual(completed.status, 200);
    assert.strictEqual(completed.body.status, 'completed');

    // A write after it waits for every reaction still open on intake, so any
    // rollback would have happened by the time it's answered.
    assert.strictEqual((await send(mock, 'PATCH', TIPS, { amount: 140 })).status, 200);
    assert.strictEqual((await send(mock, 'GET', path)).body.status, 'completed');
    assert.deepStrictEqual(errors.filter((line) => line.includes('Machine onEvent')), []);
  } finally {
    console.log = log; console.warn = warn; console.error = error;
  }
});
