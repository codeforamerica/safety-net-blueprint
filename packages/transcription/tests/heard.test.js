/**
 * The lines a session is hearing, from its line events, until each finished
 * line is an entry of the transcript (web-components/heard.js).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heardAfter, heardAfterEntry, stillHeard } from '../web-components/heard.js';

const event = (kind, key, text, speaker, id) => ({ id, type: `transcription.session.${kind}`, data: { key, text, speaker } });
const after = (events) => events.reduce(heardAfter, new Map());

test('the line still being heard is the newest update whose line hasn\'t finished', () => {
  const heard = after([
    event('line_updated', 'l1', 'Who'),
    event('line_finished', 'l1', 'Who lives with you?', 'staff', 'e1'),
    event('line_updated', 'l2', 'My', 'client'),
    event('line_updated', 'l2', 'My mother', 'client'),
  ]);
  assert.deepEqual(stillHeard(heard), { text: 'My mother', speaker: 'client' });
});

test('a finished line stays, as it\'s kept, until the entry it became is created', () => {
  const finished = after([event('line_updated', 'l1', 'Who'), event('line_finished', 'l1', 'Who lives with you?', 'staff', 'e1')]);
  assert.equal(stillHeard(finished), undefined, 'no longer being heard');
  assert.deepEqual([...finished.values()], [{ text: 'Who lives with you?', speaker: 'staff', finished: 'e1' }]);
  assert.equal(heardAfterEntry(finished, 'e9').size, 1, 'another line\'s entry');
  assert.equal(heardAfterEntry(finished, 'e1').size, 0, 'its own: the entry created from line_finished e1');
});

test('a late update doesn\'t bring back a finished line as still being heard', () => {
  const heard = after([event('line_finished', 'l1', 'Who lives with you?', 'staff', 'e1'), event('line_updated', 'l1', 'Who lives')]);
  assert.equal(stillHeard(heard), undefined);
});

test('a line\'s update keeps its place among the lines being heard', () => {
  const heard = after([event('line_updated', 'l1', 'Who'), event('line_updated', 'l2', 'My'), event('line_updated', 'l1', 'Who lives')]);
  assert.deepEqual(stillHeard(heard), { text: 'My', speaker: undefined });
});
