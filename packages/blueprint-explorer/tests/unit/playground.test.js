/**
 * The playground's conversation: what the transcript shows, from the
 * transcript's entries and the session's events.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { transcriptRows, lineInProgress, durationMs, dueAt, stateName } from '../../src/playground/conversation.js';
import { reachableByEnvironment, conversationOperations, conversationCapability } from '../../src/playground/build.js';
import { readEnvironments } from '../../src/lib/environments.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import yaml from 'js-yaml';
import { discover, load } from '@codeforamerica/blueprint-core';
import { explorerConfigDir, releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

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

describe('the services the page can reach', () => {
  it("are worked out for every environment, for the page to read for the one picked", () => {
    // The harness's dev-browser transcribes in the page with Whisper;
    // dev-browser-hybrid adds the fake service that needs the visitor signed
    // in; dev-localhost mocks nothing in the page.
    assert.deepEqual(reachableByEnvironment(explorerConfigDir, readEnvironments(explorerConfigDir)), {
      'dev-browser': ['whisper'],
      'dev-browser-hybrid': ['whisper', 'fake-secured'],
      'dev-localhost': [],
    });
  });
});

describe('what the conversation takes from the contracts', () => {
  const docs = () => discover(releaseDir).map(load);

  it('calls each operation where its API is served, with the server\'s base path', () => {
    const operations = conversationOperations(docs());
    assert.deepEqual(operations.startTranscriptionSession, { method: 'POST', path: '/communication/transcription-sessions/{transcriptionSessionId}/start', capability: 'transcripts' });
    assert.equal(operations.addTranscriptEntry.path, '/communication/transcripts/{transcriptId}/entries');
    assert.equal(operations.listEvents.path, '/platform/events');
  });

  it('follows a set that serves the API somewhere else', () => {
    // A Doc is made from its content, so the moved document is loaded again
    // from a copy with its server changed, not changed in place.
    const moved = docs();
    const at = moved.findIndex((doc) => doc.content?.paths?.['/transcripts']);
    const { path, content, ...rest } = moved[at];
    const dir = mkdtempSync(join(tmpdir(), 'playground-'));
    try {
      const copy = join(dir, 'transcripts-openapi.yaml');
      writeFileSync(copy, yaml.dump({ ...content, servers: [{ url: 'http://localhost:1080/talk' }] }));
      moved[at] = load({ path: copy, relativePath: rest.relativePath, url: rest.url, package: rest.package, domain: rest.domain, type: rest.type });
      assert.equal(conversationOperations(moved).createTranscript.path, '/talk/transcripts');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails the build, naming them, when the contracts lack an operation it calls', () => {
    const without = docs().filter((doc) => !doc.content?.paths?.['/transcripts']);
    assert.throws(() => conversationOperations(without), /the contracts have no createTranscript, .*which the conversation calls/);
  });

  it("starts each create from its request example in the contracts", () => {
    const operations = conversationOperations(docs());
    assert.deepEqual(operations.createTranscriptionSession.start, {
      profileId: '7a1e0c2d-0000-4000-8000-0000000000b1', model: 'whisper-tiny.en', client: 'interview-assistant/0.1.0', startedAt: '2026-01-15T14:00:00Z', consentGiven: true,
    });
    // The typed example has no model, so the schema's own example is there,
    // for a profile with a service; the page leaves it out under one without.
    assert.deepEqual(operations.createTranscript.start, {
      profileId: '7a1e0c2d-0000-4000-8000-0000000000b3', client: 'webchat/2.1.0', startedAt: '2026-01-15T14:00:00Z', consentGiven: true, model: 'scribe_v2',
    });
  });

  it("takes the model from the schema's own example when a set's request example has none", () => {
    const without = docs();
    const sessions = without.find((doc) => doc.content?.paths?.['/transcription-sessions']);
    delete sessions.content.paths['/transcription-sessions'].post.requestBody.content['application/json'].example;
    assert.deepEqual(conversationOperations(without).createTranscriptionSession.start, { model: 'scribe_v2' });
  });

  it("is part of the capability its operations' documents declare", () => {
    assert.equal(conversationCapability(docs()), 'transcripts');
  });
});
