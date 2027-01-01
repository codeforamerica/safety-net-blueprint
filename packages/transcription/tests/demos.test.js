/**
 * Transcription's conversation demo: what it shows of a transcript, and what
 * it reads from the set's contracts.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { transcriptRows, lineInProgress, stateName } from '../demos/conversation.js';
import { fileURLToPath } from 'node:url';
import { discover, load } from '@codeforamerica/blueprint-core';
import { conversationOperations, fromContracts, speakersOf } from '../demos/from-contracts.js';

const event = (type, key, text, time) => ({ type: `transcription.session.${type}`, time, data: { key, text } });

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
      event('line_updated', 'l1', 'Is the', '2026-10-12T10:00:01Z'),
      event('line_finished', 'l1', 'Is the meeting still on?', '2026-10-12T10:00:02Z'),
      event('line_updated', 'l2', 'Yes', '2026-10-12T10:00:03Z'),
      event('line_updated', 'l2', 'Yes, at two', '2026-10-12T10:00:04Z'),
    ];
    assert.deepEqual(lineInProgress(events), { text: 'Yes, at two', speaker: undefined });
    assert.equal(lineInProgress(events.slice(0, 2)), null);
  });

  it('names a state in words', () => {
    assert.equal(stateName('connected'), 'Connected');
    assert.equal(stateName('idle_check'), 'Idle check');
  });
});

/** A set's contracts, as few as the demo reads. */
function contracts() {
  const operation = (operationId, extra = {}) => ({ operationId, ...extra });
  const transcripts = {
    type: 'openapi',
    domain: 'transcription',
    // The schemas with fixed values, as core's model lists them.
    model: { schemas: { '#/components/schemas/Speaker': { values: [{ value: 'staff' }, { value: 'client' }] } } },
    content: {
      paths: {
        '/sessions': { post: operation('createSession', { requestBody: { content: { 'application/json': { example: { profileId: 'p1', model: 'whisper-tiny.en' } } } } }) },
        '/sessions/{sessionId}': { get: operation('getSession') },
        '/sessions/{sessionId}/start': { post: operation('startSession') },
        '/sessions/{sessionId}/pause': { post: operation('pauseSession') },
        '/sessions/{sessionId}/resume': { post: operation('resumeSession') },
        '/sessions/{sessionId}/stop': { post: operation('stopSession') },
        '/transcripts': {
          post: operation('createTranscript', {
            requestBody: { content: { 'application/json': { example: { profileId: 'p2' }, schema: { $ref: '#/components/schemas/TranscriptCreate' } } } },
          }),
        },
        '/transcripts/{transcriptId}': { get: operation('getTranscript') },
        '/transcripts/{transcriptId}/entries': { get: operation('listTranscriptEntries'), post: operation('addTranscriptEntry') },
        '/transcripts/{transcriptId}/pause': { post: operation('pauseTranscript') },
        '/transcripts/{transcriptId}/resume': { post: operation('resumeTranscript') },
        '/transcripts/{transcriptId}/close': { post: operation('closeTranscript') },
        '/profiles/{profileId}': { get: operation('getTranscriptionProfile'), patch: operation('updateTranscriptionProfile') },
      },
      components: { schemas: { TranscriptCreate: { properties: { model: { example: 'scribe_v2' } } }, Speaker: { oneOf: [{ const: 'staff' }, { const: 'client' }] } } },
    },
  };
  const events = { type: 'openapi', domain: 'platform', content: { paths: { '/events': { get: operation('listEvents') } } } };
  const config = {
    type: 'config',
    domain: 'transcription',
    content: { profiles: { entries: [{ id: 'typed', provider: 'none' }, { id: 'spoken', provider: 'whisper', languages: ['en-US'] }] } },
  };
  const machine = {
    type: 'state-machine',
    content: { machines: [{ object: 'Transcript', states: [{ id: 'recording', description: 'It keeps what is said.' }], actions: [{ id: 'close' }] }] },
  };
  const annotations = { type: 'annotations', content: { operations: { 'transcript.close': { label: 'End' } }, schema: { 'transcriptEntry.speaker.client': { label: 'Person' } } } };
  return [transcripts, events, config, machine, annotations];
}

describe('what the conversation takes from the contracts', () => {
  it('finds each operation it calls by its id, with its path in its API and the context whose API it is', () => {
    const operations = conversationOperations(contracts());
    assert.deepEqual(operations.startSession, { method: 'POST', path: '/sessions/{sessionId}/start', domain: 'transcription' });
    assert.deepEqual(operations.listEvents, { method: 'GET', path: '/events', domain: 'platform' });
  });

  it('starts each create from its request example, with the model from the schema\'s own example when the example has none', () => {
    const operations = conversationOperations(contracts());
    assert.deepEqual(operations.createSession.start, { profileId: 'p1', model: 'whisper-tiny.en' });
    assert.deepEqual(operations.createTranscript.start, { profileId: 'p2', model: 'scribe_v2' });
  });

  it('says which operations are missing, when the contracts lack one it calls', () => {
    const without = contracts().filter((doc) => doc.domain !== 'platform');
    assert.throws(() => conversationOperations(without), /The contracts have no listEvents, which the conversation calls/);
  });

  it("runs under the set's first profile with a service, spoken, and the first with none, typed, unless the settings name others", () => {
    assert.deepEqual(fromContracts(contracts()).profiles, { spoken: 'spoken', typed: 'typed' });
  });

  it("calls things what the set's annotations do, and says what each state means as its state machine does", () => {
    const { labels, states, speakers } = fromContracts(contracts());
    assert.deepEqual(labels.transcript, { close: 'End' });
    assert.deepEqual(labels.speakers, { client: 'Person' });
    assert.deepEqual(states.transcript, { recording: 'It keeps what is said.' });
    assert.deepEqual(speakers, ['staff', 'client']);
  });
});

describe("what the conversation takes from the package's own contracts", () => {
  const docs = discover(fileURLToPath(new URL('../contracts', import.meta.url))).map(load);

  it('finds who can say a line, so a typed conversation has a box for each, however the contract writes the values', () => {
    const speakers = speakersOf(docs);
    assert.ok(speakers.includes('staff') && speakers.includes('client'), `speakers: ${JSON.stringify(speakers)}`);
  });
});
