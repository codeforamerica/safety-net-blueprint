/**
 * The playground's conversation: what the transcript shows, from the
 * transcript's entries and the session's events.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { transcriptRows, lineInProgress, durationMs, dueAt, stateName } from '../../src/playground/conversation.js';

const event = (type, key, text, time) => ({ type: `communication.transcription_session.${type}`, time, data: { key, text } });

describe("the conversation's transcript", () => {
  it('shows entries in order, a pause and a gap as stretches, and the line still being heard last', () => {
    const rows = transcriptRows([
      { kind: 'line', startedAt: '2026-10-12T10:00:03Z', text: 'Second', speaker: 'client' },
      { kind: 'pause', startedAt: '2026-10-12T10:00:02Z' },
      { kind: 'line', startedAt: '2026-10-12T10:00:01Z', text: 'First', speaker: 'staff' },
      { kind: 'gap', startedAt: '2026-10-12T10:00:00Z' },
    ], { text: 'Third, so', speaker: 'staff' });
    assert.deepEqual(rows.map((row) => row.kind), ['gap', 'line', 'pause', 'line', 'heard']);
    assert.equal(rows[2].text, 'Off the record: nothing was heard or kept');
    assert.equal(rows.at(-1).text, 'Third, so');
  });

  it("finds the line still being heard: the latest update whose line hasn't finished", () => {
    const events = [
      event('line_updated', 'l1', 'Who', '2026-10-12T10:00:01Z'),
      event('line_finished', 'l1', 'Who lives with you?', '2026-10-12T10:00:02Z'),
      event('line_updated', 'l2', 'My', '2026-10-12T10:00:03Z'),
      event('line_updated', 'l2', 'My mother', '2026-10-12T10:00:04Z'),
    ];
    assert.deepEqual(lineInProgress(events), { text: 'My mother', speaker: undefined });
    assert.equal(lineInProgress(events.slice(0, 2)), null);
  });
});

describe('the timer service the page plays', () => {
  it('reads a duration, and when a timer asked for after one is due', () => {
    assert.equal(durationMs('PT30S'), 30_000);
    assert.equal(durationMs('PT1M'), 60_000);
    assert.equal(durationMs('P1DT1H'), 90_000_000);
    assert.equal(durationMs('PT'), null);
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAfter: 'PT1M' } }), Date.parse('2026-10-12T10:01:00Z'));
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAt: '2026-10-12T11:00:00Z' } }), Date.parse('2026-10-12T11:00:00Z'));
  });

  it('names a state in words', () => {
    assert.equal(stateName('connected'), 'Connected');
    assert.equal(stateName('idle_check'), 'Idle check');
  });
});
