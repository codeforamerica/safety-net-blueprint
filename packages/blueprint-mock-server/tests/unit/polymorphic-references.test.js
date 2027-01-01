/**
 * Polymorphic references: an id whose resource is named by a type field
 * beside it. Checked when written, like any relationship, and reached by a
 * delete's onDelete. Against the harness, whose suggestions name a member or
 * an income (subjectType) and cascade with it, and cite transcript lines as
 * evidence, which refuse deleting them.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createMockServer } from '../../src/server.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const contracts = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
const APPLICATION = '11111111-1111-4111-8111-111111111111';
const ROSA = '11111111-1111-4111-8111-100000000001';
const SALARY = '11111111-1111-4111-8111-200000000004';
const NOBODY = '99999999-9999-4999-8999-000000000000';
const TRANSCRIPT = '7a1e0c2d-0000-4000-8000-000000000001';
const LINE = '7a1e0c2d-0000-4000-8000-0000000000e1';

let mock;
beforeEach(async () => {
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  try { mock = await createMockServer({ contracts, seed: true }); } finally { console.log = log; console.warn = warn; }
});

const send = async (method, path, body) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method,
    headers: { 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const inform = (subjectType, subjectId) => send('POST', '/decision-support/suggestions', {
  kind: 'informing', subjectType, subjectId, category: 'earned-income-varies', message: 'Her wages vary week to week.',
});

test('a suggestion about a record of the type it names is proposed', async () => {
  const { status, body } = await inform('application_income', SALARY);
  assert.strictEqual(status, 201, JSON.stringify(body));
});

test('a suggestion about a record that isn\'t there is refused, by the type it names', async () => {
  const { status, body } = await inform('application_income', NOBODY);
  assert.strictEqual(status, 422, JSON.stringify(body));
  assert.ok(body.details.some((d) => d.field === 'subjectId' && /ApplicationIncome/.test(d.message)), JSON.stringify(body));
  // The id of a member is not the id of an income.
  assert.strictEqual((await inform('application_income', ROSA)).status, 422);
});

test('a suggestion goes with the record it\'s about, through a cascade that reaches it', async () => {
  const { body: suggestion } = await inform('application_income', SALARY);
  assert.strictEqual((await send('DELETE', `/intake/applications/${APPLICATION}/members/${ROSA}`)).status, 204);
  assert.strictEqual((await send('GET', `/decision-support/suggestions/${suggestion.id}`)).status, 404);
});

test('a record a suggestion cites as evidence can\'t be deleted while the suggestion is kept', async () => {
  const { status, body: suggestion } = await send('POST', '/decision-support/suggestions', {
    kind: 'informing', subjectType: 'application_income', subjectId: SALARY, category: 'earned-income-varies',
    evidence: [{ sourceType: 'transcript_entry', sourceId: LINE }],
  });
  assert.strictEqual(status, 201, JSON.stringify(suggestion));
  // Deleting the transcript would take the cited line with it.
  const refused = await send('DELETE', `/transcription/transcripts/${TRANSCRIPT}`);
  assert.strictEqual(refused.status, 409, JSON.stringify(refused.body));
  assert.strictEqual((await send('GET', `/decision-support/suggestions/${suggestion.id}`)).status, 200);
  assert.strictEqual((await send('GET', `/transcription/transcripts/${TRANSCRIPT}`)).status, 200);
});
