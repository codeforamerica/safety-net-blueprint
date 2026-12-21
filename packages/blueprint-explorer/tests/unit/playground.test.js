/**
 * The playground's conversation: the timer service the page plays, and what
 * it takes from the contracts. Transcription's components show the rest, and
 * are tested in their package.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { durationMs, dueAt } from '../../src/playground/conversation.js';
import { conversationDomain, sessionModel } from '../../src/playground/build.js';
import { discover, load } from '@codeforamerica/blueprint-core';
import { releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

describe('the timer service the page plays', () => {
  it('reads a duration, and when a timer asked for after one is due', () => {
    assert.equal(durationMs('PT30S'), 30_000);
    assert.equal(durationMs('PT1M'), 60_000);
    assert.equal(durationMs('P1DT1H'), 90_000_000);
    assert.equal(durationMs('PT'), null);
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAfter: 'PT1M' } }), Date.parse('2026-10-12T10:01:00Z'));
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAt: '2026-10-12T11:00:00Z' } }), Date.parse('2026-10-12T11:00:00Z'));
  });
});

describe('what the conversation takes from the contracts', () => {
  const docs = () => discover(releaseDir).map(load);

  it("asks for the model the contracts' example session gives", () => {
    assert.equal(sessionModel(docs()), 'whisper-tiny.en');
  });

  it("takes the model from the schema's own example when a set's request example has none", () => {
    const without = docs();
    const sessions = without.find((doc) => doc.content?.paths?.['/sessions']);
    delete sessions.content.paths['/sessions'].post.requestBody.content['application/json'].example;
    assert.equal(sessionModel(without), 'scribe_v2');
  });

  it("is part of the context its transcripts' API declares", () => {
    assert.equal(conversationDomain(docs()), 'transcription');
  });
});
