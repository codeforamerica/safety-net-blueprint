/**
 * A record carrying a JSON Patch call, of any resource: the patch is tried
 * against the composition when the record is made, as core's OperationCall
 * says, and nothing is saved. Against the harness's applicationDetails and
 * Rosa's seeded application, with a made-up plans API beside them whose Plan
 * holds a change to make later.
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load, generate } from '@codeforamerica/blueprint-core';
import { createMockServer } from '../../src/server.js';
import { releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

const APPLICATION = '11111111-1111-4111-8111-111111111111';
const SALARY = '11111111-1111-4111-8111-200000000004';
const DETAILS = `/intake/applications/${APPLICATION}/details`;

const json = (schema) => ({ content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } });
const plans = {
  openapi: '3.1.0',
  info: { title: 'Plans', version: '1.0.0', 'x-domain': 'planning' },
  servers: [{ url: 'http://localhost:1080/planning' }],
  paths: {
    '/plans': { post: { operationId: 'createPlan', requestBody: json('Plan'), responses: { 201: json('Plan') } } },
    '/plans/{planId}': {
      parameters: [{ name: 'planId', in: 'path', required: true, schema: { type: 'string' } }],
      get: { operationId: 'getPlan', responses: { 200: json('Plan') } },
    },
  },
  components: {
    schemas: {
      Plan: {
        type: 'object',
        required: ['change'],
        properties: {
          id: { type: 'string', format: 'uuid', readOnly: true },
          change: { $ref: 'https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/OperationCall' },
        },
      },
    },
  },
};
const plansDoc = load({
  path: '/x/domains/planning/planning-openapi.yaml', relativePath: 'domains/planning/planning-openapi.yaml',
  domain: 'planning', type: 'openapi', content: plans,
});
const contracts = generate([...discover(releaseDir).map(load), plansDoc], 'artifact');

let mock;
beforeEach(async () => {
  const log = console.log; const warn = console.warn; console.log = () => {}; console.warn = () => {};
  try { mock = await createMockServer({ contracts, seed: true }); } finally { console.log = log; console.warn = warn; }
});

const send = async (method, path, body) => {
  const response = await mock.fetch(new Request(`http://localhost${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const plan = (payload) => send('POST', '/planning/plans', {
  change: {
    operationId: 'updateApplicationDetails',
    parameters: [{ name: 'applicationId', in: 'path', value: APPLICATION }],
    requestBody: { contentType: 'application/json-patch+json', payload },
  },
});
const salary = async () => (await send('GET', DETAILS)).body.incomes[SALARY].amount;

test('a plan whose patch would apply is made, and the composition is unchanged', async () => {
  const { status, body } = await plan([
    { op: 'test', path: `/incomes/${SALARY}/amount`, value: 1100 },
    { op: 'replace', path: `/incomes/${SALARY}/amount`, value: 1250 },
  ]);
  assert.equal(status, 201, JSON.stringify(body));
  assert.equal(await salary(), 1100);
});

test('a replace with no test before it is refused with 422, naming the change in the plan\'s field', async () => {
  const { status, body } = await plan([{ op: 'replace', path: `/incomes/${SALARY}/amount`, value: 1250 }]);
  assert.equal(status, 422, JSON.stringify(body));
  assert.equal(body.details[0].field, 'change.requestBody.payload[0]');
});

test('a failed test is refused with 409', async () => {
  const { status, body } = await plan([
    { op: 'test', path: `/incomes/${SALARY}/amount`, value: 999 },
    { op: 'replace', path: `/incomes/${SALARY}/amount`, value: 1250 },
  ]);
  assert.equal(status, 409, JSON.stringify(body));
});

test('a record the patch names that neither exists nor is made in it is refused with 422', async () => {
  const { status, body } = await plan([
    { op: 'add', path: `/incomes/${crypto.randomUUID()}`, value: { memberId: crypto.randomUUID(), source: 'earned', amount: 1, frequency: 'monthly' } },
  ]);
  assert.equal(status, 422, JSON.stringify(body));
  assert.match(body.details[0].field, /^change\.requestBody\.payload\[0\]/);
});
