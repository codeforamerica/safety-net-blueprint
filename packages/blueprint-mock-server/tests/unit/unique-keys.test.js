/**
 * A resource's unique keys (x-unique-keys): a record repeating an existing
 * one by a key's fields, both matching its where, is found, with values
 * compared as written apart from case, spacing, key order and the ids a
 * patch makes up.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repeatedRecord, idsInStore } from '../../src/unique-keys.js';

const OPERATION_CALL = { $ref: 'https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/OperationCall' };

const schema = {
  'x-unique-keys': [
    { fields: ['call'], where: 'item.status in ["open", "turned_down"]' },
    { fields: ['subject', 'note'], where: 'has(item.note)' },
  ],
  properties: { call: OPERATION_CALL, subject: { type: 'string' }, note: { type: 'string' }, status: { type: 'string' } },
};

const call = (overrides = {}) => ({ operationId: 'updateThing', parameters: [{ name: 'thingId', in: 'path', value: 't1' }], requestBody: { payload: { name: 'Rosa' } }, ...overrides });

test('a record repeating an existing one by a key is found, naming the key', () => {
  const existing = [{ id: 'a', status: 'open', call: call() }];
  const found = repeatedRecord({ status: 'open', call: call() }, existing, schema);
  assert.equal(found.repeats.id, 'a');
  assert.deepEqual(found.key.fields, ['call']);
});

test('only records the where is true for count, the new one and the existing ones', () => {
  assert.equal(repeatedRecord({ status: 'open', call: call() }, [{ id: 'a', status: 'done', call: call() }], schema), null);
  assert.equal(repeatedRecord({ status: 'done', call: call() }, [{ id: 'a', status: 'open', call: call() }], schema), null);
});

test('a where reading a field a record lacks is false for it; has() asks', () => {
  const existing = [{ id: 'a', subject: 's1' }];
  assert.equal(repeatedRecord({ subject: 's1' }, existing, schema), null);
  assert.equal(repeatedRecord({ subject: 's1', note: 'Hi' }, [{ id: 'a', subject: 's1', note: 'hi ' }], schema).repeats.id, 'a');
});

test('case, spacing, key order and a call\'s parameter order and headers don\'t matter', () => {
  const existing = [{ id: 'a', status: 'open', call: call({ requestBody: { payload: { name: 'Rosa  Diaz' } } }) }];
  const record = {
    status: 'open',
    call: call({
      parameters: [{ name: 'trace', in: 'header', value: 'x' }, { name: 'thingId', in: 'path', value: 't1' }],
      requestBody: { payload: { name: ' rosa diaz' } },
    }),
  };
  assert.equal(repeatedRecord(record, existing, schema).repeats.id, 'a');
  assert.equal(repeatedRecord({ status: 'open', call: call({ requestBody: { payload: { name: 'Maria' } } }) }, existing, schema), null);
});

test('in a JSON Patch, ids of records it makes compare by order; ids of existing records as they are', () => {
  const patch = (member, income, amount = 600) => call({
    requestBody: {
      contentType: 'application/json-patch+json',
      payload: [
        { op: 'add', path: `/members/${member}`, value: { firstName: 'Maria' } },
        { op: 'add', path: `/incomes/${income}`, value: { memberId: member, amount } },
      ],
    },
  });
  const existing = [{ id: 'a', status: 'turned_down', call: patch('m1', 'i1') }];
  assert.equal(repeatedRecord({ status: 'open', call: patch('m2', 'i2') }, existing, schema).repeats.id, 'a');
  assert.equal(repeatedRecord({ status: 'open', call: patch('m2', 'i2', 700) }, existing, schema), null);
  // m1 is a record already, so it isn't made up: m1 and m2 differ.
  const exists = (id) => id === 'm1';
  assert.equal(repeatedRecord({ status: 'open', call: patch('m2', 'i2') }, existing, schema, undefined, exists), null);
});

test('a schema with no unique keys has no repeats', () => {
  assert.equal(repeatedRecord({ call: call() }, [{ id: 'a', call: call() }], { properties: {} }), null);
});

test('the ids in a store are read once, across its collections', () => {
  let reads = 0;
  const exists = idsInStore({ snapshot: () => { reads += 1; return { things: [{ id: 't1' }], people: [{ id: 'p1' }] }; } });
  assert.equal(exists('p1'), true);
  assert.equal(exists('nobody'), false);
  assert.equal(reads, 1);
});
