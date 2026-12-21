/**
 * validateRouting checks routing against its schema and against the contract
 * set it routes, run against the harness's built contracts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load, validateRouting } from '../../src/index.js';
import { releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

const harness = releaseDir;
const docs = discover(harness).map(load);
const check = (...routing) => validateRouting({ routing }, docs);
// The transcription sessions' adapter's operations: answered outside the contracts, routed by naming them.
const ADAPTER = ['startStream', 'stopStream', 'pauseStream', 'requestCredentials'];

test('an adapter\'s operations routed to a module for one provider pass', () => {
  const { errors, warnings } = check({ operation: ADAPTER, match: { provider: 'whisper' }, handler: './whisper.js' });
  assert.deepEqual({ errors, warnings }, { errors: [], warnings: [] });
});

test('two implementations of one adapter, by match, pass; the same match twice does not', () => {
  assert.deepEqual(check({ operation: ADAPTER, match: { provider: 'whisper' }, handler: './w.js' }, { operation: ADAPTER, match: { provider: 'aws-transcribe' }, handler: './t.js' }).errors, []);
  assert.match(check({ operation: ADAPTER, match: { provider: 'whisper' }, handler: './w.js' }, { operation: [...ADAPTER].reverse(), match: { provider: 'whisper' }, handler: './x.js' }).errors[0], /configured more than once/);
});

test('a match value the field does not allow is an error, listing what it does', () => {
  assert.match(check({ operation: ADAPTER, match: { provider: 'whispr' }, handler: './w.js' }).errors[0], /matches provider "whispr", which provider doesn't allow\. It allows: .*whisper/);
});

test('a match on a domain is an error', () => {
  assert.deepEqual(check({ domain: 'transcription', match: { provider: 'whisper' }, to: 'https://x.example' }).errors,
    ['Routed domain "transcription" has a match, so it routes operations, not a domain']);
});

test('a match on a field no request it routes has is an error', () => {
  assert.match(check({ operation: 'createTranscript', match: { provider: 'whisper' }, to: 'https://x.example' }).errors[0], /matches "provider", which no request it routes has/);
});

test('a route takes exactly one of to and handler', () => {
  assert.match(check({ domain: 'transcription', to: 'https://x.example', handler: './a.js' }).errors[0], /exactly one of "to" or "handler"/);
  assert.match(check({ domain: 'transcription' }).errors[0], /needs exactly one of "to" or "handler"/);
});

test('a handler in a file is a JavaScript module', () => {
  assert.match(check({ operation: ADAPTER, handler: './whisper.ts' }).errors[0], /handler, in a file, is a JavaScript module/);
});

test('an API declared within a domain is routed with its domain; a domain\'s own API is the domain', () => {
  assert.deepEqual(check({ domain: 'transcription', api: 'sessions', to: 'https://x.example' }).errors, []);
  assert.deepEqual(check({ api: 'sessions', to: 'https://x.example' }).errors,
    ['Routed API "sessions" names an API without its domain: an API is declared within a domain, and named with it']);
  assert.deepEqual(check({ domain: 'transcription', api: 'transcripts', to: 'https://x.example' }).errors,
    ['Routed API "transcripts" of transcription: transcription declares no API "transcripts". APIs declared within it: sessions']);
  assert.match(check({ domain: 'transcription', operation: 'createTranscript', to: 'https://x.example' }).errors[0], /needs exactly one of "domain" or "operation"/);
});

test('an except can keep an API declared within the domain', () => {
  assert.deepEqual(check({ domain: '*', to: 'https://x.example', except: [{ domain: 'transcription', api: 'sessions' }] }).errors, []);
  assert.deepEqual(check({ domain: 'transcription', to: 'https://x.example', except: [{ domain: 'transcription', api: 'sessions' }] }).errors, []);
  assert.match(check({ domain: 'intake', to: 'https://x.example', except: [{ domain: 'transcription', api: 'sessions' }] }).errors[0], /which isn't inside it/);
});

test('naming something the contracts do not declare is an error, listing what they do', () => {
  assert.match(check({ domain: 'transcriptoin', to: 'https://x.example' }).errors[0], /declares no APIs\. Domains the contracts declare: .*transcription/);
  assert.match(check({ operation: 'createTranscrip', to: 'https://x.example' }).errors[0], /names no operation the contracts declare/);
  assert.match(check({ operation: ['startStream', 'startStreem'], to: 'https://x.example' }).errors[0], /"startStreem" names no operation the contracts declare/);
});

test('every problem is listed, not only the first', () => {
  assert.equal(check({ domain: 'nope', to: 'https://x.example' }, { operation: 'nada', to: 'https://x.example' }).errors.length, 2);
});

test('an except names a domain on *, and an operation in the entry\'s domain', () => {
  assert.deepEqual(check({ domain: '*', to: 'https://x.example', except: [{ domain: 'transcription' }] }).errors, []);
  assert.deepEqual(check({ domain: 'transcription', to: 'https://x.example', except: [{ operation: 'createTranscript' }] }).errors, []);
  assert.match(check({ domain: 'intake', to: 'https://x.example', except: [{ domain: 'transcription' }] }).errors[0], /excepts domain "transcription", which isn't inside it/);
  assert.match(check({ domain: 'intake', to: 'https://x.example', except: [{ operation: 'createTranscript' }] }).errors[0], /excepts "createTranscript", which isn't inside it/);
});

test('an operation routed apart from its domain warns; an external one does not', () => {
  const apart = check({ operation: 'createTranscript', to: 'https://x.example' });
  assert.deepEqual(apart.errors, []);
  assert.match(apart.warnings[0], /routed apart from the rest of transcription/);
  assert.deepEqual(check({ operation: 'requestCredentials', to: 'https://x.example' }).warnings, []);
  // Its domain routed too: nothing is split.
  assert.deepEqual(check({ domain: 'transcription', to: 'https://a.example' }, { operation: 'createTranscript', to: 'https://b.example' }).warnings, []);
});

test('a routing file can name its schema, for an editor', () => {
  const { errors } = validateRouting({ $schema: 'https://contracts.codeforamerica.org/core/schemas/routing-schema.yaml', routing: [{ domain: 'transcription', to: 'https://x.example' }] }, docs);
  assert.deepEqual(errors, []);
});

// What a routing answers, as the platform's environment endpoint gives it
// (platform-environment-openapi.yaml).
const body = (schema) => ({ requestBody: { content: { 'application/json': { schema } } } });

test('an operation the contracts answer is answered, with nothing narrowed', () => {
  assert.deepEqual(check().answered.listTranscripts, {});
});

test('an operation answered outside the contracts is answered only where routing covers it', () => {
  assert.equal(check().answered.startStream, undefined);
  assert.deepEqual(check({ operation: ADAPTER, to: 'https://adapter.example' }).answered.startStream, {});
});

test('entries chosen by one field answer for its values, as its enum', () => {
  const { answered } = check(
    { operation: ADAPTER, match: { provider: 'whisper' }, handler: './w.js' },
    { operation: ADAPTER, match: { provider: 'aws-transcribe' }, handler: './t.js' });
  assert.deepEqual(answered.startStream, body({ properties: { provider: { enum: ['whisper', 'aws-transcribe'] } }, required: ['provider'] }));
});

test('entries chosen by different fields answer for any one entry\'s, under anyOf', () => {
  const { answered } = check(
    { operation: 'startStream', match: { provider: 'whisper' }, handler: './w.js' },
    { operation: 'startStream', match: { model: 'nova-3' }, handler: './n.js' });
  assert.deepEqual(answered.startStream, body({ anyOf: [
    { allOf: [{ properties: { provider: { enum: ['whisper'] } }, required: ['provider'] }] },
    { allOf: [{ properties: { model: { enum: ['nova-3'] } }, required: ['model'] }] },
  ] }));
});
