import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load } from '@codeforamerica/blueprint-core';
import { answeredFromExamples } from '../../src/try-it/adapters.js';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';

const docs = discover(buildDir).map(load);
// The session adapter's operations: part of the sessions API, routed by name.
const operation = ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'];
const whisper = { operation, match: { provider: 'whisper' }, handler: { startStream: () => {} } };
const transcribe = { operation, match: { provider: 'aws-transcribe' }, to: 'https://transcribe.example.org' };

describe('answering an adapter from its contract', () => {
  it('replaces the site\'s routing for the adapter with its example responses', async () => {
    const answering = answeredFromExamples([whisper, transcribe], docs).filter((e) => [e.operation].flat().includes('startStream'));
    assert.equal(answering.length, 1);
    assert.deepEqual(Object.keys(answering[0].handler).sort(), ['pauseStream', 'requestCredentials', 'startStream', 'stopStream']);
    const started = await answering[0].handler.startStream();
    assert.equal(started.status, 202);
  });

  it('adds no routing for an adapter with no operations, only schemas, so the routing stays valid', () => {
    const bare = { type: 'openapi', adapter: true, content: { openapi: '3.1.0', paths: {}, components: { schemas: { Result: { type: 'object' } } } } };
    assert.deepEqual(answeredFromExamples([transcribe], [bare]), [transcribe]);
  });
});
