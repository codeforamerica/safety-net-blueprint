/**
 * What the set's annotations call things, from a generated client's
 * Annotations (components/labels.js).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inWords, labelOf, descriptionOf } from '../web-components/labels.js';

const client = { Annotations: { registry: { 'transcription-services.whisper': { label: 'Whisper', description: 'Runs in the page.' } } } };

test('an id in words, for one with no label', () => {
  assert.equal(inWords('in_person'), 'In person');
  assert.equal(inWords('fake-secured'), 'Fake secured');
});

test('a label from the annotations, or the id in words', () => {
  assert.equal(labelOf(client, 'registry', 'transcription-services.whisper', 'whisper'), 'Whisper');
  assert.equal(labelOf(client, 'registry', 'transcription-services.deepgram', 'deepgram'), 'Deepgram');
  assert.equal(labelOf(undefined, 'registry', 'transcription-services.whisper', 'whisper'), 'Whisper');
});

test('a description from the annotations, or none', () => {
  assert.equal(descriptionOf(client, 'registry', 'transcription-services.whisper'), 'Runs in the page.');
  assert.equal(descriptionOf(client, 'registry', 'transcription-services.deepgram'), undefined);
});
