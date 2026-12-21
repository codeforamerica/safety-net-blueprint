/**
 * Which values of a request field the environment answers an operation for,
 * read from the platform's environment endpoint (components/environment.js).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answeredValues } from '../web-components/environment.js';

const narrowed = (schema) => ({ requestBody: { content: { 'application/json': { schema } } } });
const environment = (operations) => ({ name: 'dev-browser', operations });

test('the values one field is answered for, from its enum', () => {
  const answer = environment({ startStream: narrowed({ properties: { provider: { enum: ['whisper'] } }, required: ['provider'] }) });
  assert.deepEqual(answeredValues(answer, 'startStream', 'provider'), ['whisper']);
});

test('each way in\'s values, when routes choose by different fields', () => {
  const answer = environment({ startStream: narrowed({ anyOf: [
    { allOf: [{ properties: { provider: { enum: ['whisper'] } } }] },
    { allOf: [{ properties: { provider: { enum: ['deepgram'] } } }] },
  ] }) });
  assert.deepEqual(answeredValues(answer, 'startStream', 'provider'), ['whisper', 'deepgram']);
});

test('any value, when the operation is answered with nothing narrowed, or a way in doesn\'t name the field', () => {
  assert.equal(answeredValues(environment({ startStream: {} }), 'startStream', 'provider'), null);
  const answer = environment({ startStream: narrowed({ anyOf: [
    { allOf: [{ properties: { provider: { enum: ['whisper'] } } }] },
    { allOf: [{ properties: { model: { enum: ['nova-3'] } } }] },
  ] }) });
  assert.equal(answeredValues(answer, 'startStream', 'provider'), null);
});

test('none, when the environment doesn\'t answer the operation', () => {
  assert.deepEqual(answeredValues(environment({}), 'startStream', 'provider'), []);
});

test('any value, when there\'s no environment to go by', () => {
  assert.equal(answeredValues(null, 'startStream', 'provider'), null);
});
