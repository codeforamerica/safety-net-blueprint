import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { apiPages, apiPageIndex, operationHref, recordPages, resourceOf, resourcePage } from '../../../src/lib/api-pages.js';

/** An OpenAPI document as the build gives it: its domain, content and resources, and whether it's an adapter's. */
const doc = (domain, paths, resources = [], adapter = false) => ({ type: 'openapi', adapter, domain, content: { info: {}, paths }, model: { resources } });

const sessions = doc('transcription', {
  '/sessions': { get: { tags: ['Transcription Sessions'] }, post: { tags: ['Transcription Sessions'] } },
  '/sessions/{sessionId}': { get: { tags: ['Transcription Sessions'] } },
  '/sessions/{sessionId}/start': { post: { tags: ['Transcription Sessions'] } },
}, [{ name: 'Session', paths: { collection: '/sessions', item: '/sessions/{sessionId}' } }]);
const untagged = doc('intake', {
  '/applications/{applicationId}/review/sections': { get: {} },
});

describe('resourceOf', () => {
  it("is an operation's first tag", () => {
    assert.equal(resourceOf({ tags: ['Transcripts', 'Other'] }, '/transcripts'), 'Transcripts');
  });
  it("is, untagged, the path's second literal segment, after the root collection", () => {
    assert.equal(resourceOf({}, '/applications/{applicationId}/review/sections'), 'Review');
    assert.equal(resourceOf({}, '/applications'), 'Applications');
  });
});

describe('apiPages', () => {
  it("finds each operation's page: its domain's and its resource's", () => {
    const pageOf = apiPages([sessions, untagged]);
    assert.equal(pageOf('transcription', 'POST', '/sessions/{sessionId}/start'), 'transcription-transcription-sessions');
    assert.equal(pageOf('intake', 'get', '/applications/{applicationId}/review/sections'), 'intake-review');
    assert.equal(pageOf('intake', 'get', '/nowhere'), null);
  });
  it("gives an adapter's operations no page: the reference documents the API's callers' calls", () => {
    const adapter = doc('transcription', { '/streams': { post: { tags: ['Streaming'] } } }, [], true);
    assert.equal(apiPages([sessions, adapter])('transcription', 'post', '/streams'), null);
  });
  it('gives the same pages as data, for the browser', () => {
    assert.deepEqual(Object.fromEntries(apiPageIndex([untagged])), { 'intake get /applications/{applicationId}/review/sections': 'intake-review' });
  });
  it("links an operation at its anchor on its page", () => {
    assert.equal(operationHref(resourcePage('transcription', 'Transcription Sessions'), 'post', '/sessions/{sessionId}/start'),
      '../api-reference/transcription-transcription-sessions.html#op-post-sessions-sessionId-start');
  });
});

describe('recordPages', () => {
  it("finds a record's page by its schema's name, or as its events and state machine name it", () => {
    const pageOf = recordPages([sessions]);
    assert.equal(pageOf('transcription', 'Session'), 'transcription-transcription-sessions');
    assert.equal(pageOf('transcription', 'session'), 'transcription-transcription-sessions');
    assert.equal(pageOf('transcription', 'Transcript'), null);
  });
});
