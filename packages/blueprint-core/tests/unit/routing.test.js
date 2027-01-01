/**
 * validateRouting checks routing against its schema and against the contract
 * set it routes, run against the harness's built contracts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load } from '../../src/index.js';
import { validateRouting } from '../../src/routing.js';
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
  assert.match(check({ domain: '*', to: 'https://x.example', except: [{ domain: 'no-such-domain' }] }).errors[0], /excepts domain "no-such-domain", which declares no APIs/);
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

test('a target is an absolute URL with no username or password', () => {
  assert.match(check({ operation: 'createTranscript', to: '/elsewhere' }).errors[0], /"to" must match pattern/);
  // The file is configuration, and is printed, logged and committed.
  for (const to of ['https://user:secret@transcription.example.gov', 'https://token@transcription.example.gov/api']) {
    assert.match(check({ operation: 'createTranscript', to }).errors[0], /"to" must match pattern/, to);
  }
  // An @ in the path is not a credential.
  assert.deepEqual(check({ operation: 'createTranscript', to: 'https://transcription.example.gov/@v1' }).errors, []);
});

test('an unknown key is an error, not ignored', () => {
  // `includeHeader` ignored would mean the header it names is quietly dropped.
  assert.match(check({ domain: 'transcription', to: 'https://x.example', includeHeader: ['Authorization'] }).errors[0], /unknown key "includeHeader"/);
});

test('a timeout is a whole number', () => {
  assert.match(check({ domain: 'transcription', to: 'https://x.example', timeoutMs: '5000' }).errors[0], /"timeoutMs" must be integer/);
});

test('the same domain or operation twice is an error', () => {
  for (const name of [{ domain: 'transcription' }, { operation: 'createTranscript' }, { operation: ['createTranscript', 'getTranscript'] }]) {
    assert.match(check({ ...name, to: 'https://a.example' }, { ...name, to: 'https://b.example' }).errors.join('\n'), /configured more than once/);
  }
});

test('routing that is not a list is an error', () => {
  assert.match(validateRouting({ routing: { domain: 'transcription' } }, docs).errors[0], /routing must be array/);
});

test('a send operation is an error: an API sends its own events', () => {
  assert.match(check({ operation: 'sendTranscriptionTranscriptCreated', to: 'https://x.example' }).errors[0], /is a send operation/);
});

test('an operation entry takes no except', () => {
  assert.match(check({ operation: 'createTranscript', except: [{ operation: 'getTranscript' }], to: 'https://x.example' }).errors.join('\n'), /takes no except/);
});
