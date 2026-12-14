import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { entryFor, entryName, matchText, routingInUse, destinationOf, awayFrom } from '../../src/try-it/routing.js';

// The session adapter's operation is in the sessions API declared within communication; a transcript's, in communication's own.
const adapter = { operationId: 'requestCredentials', api: 'transcription-sessions', domain: 'communication' };
const transcripts = { operationId: 'createTranscript', api: null, domain: 'communication' };

describe('entryFor', () => {
  it('finds no entry when nothing is routed', () => {
    assert.equal(entryFor([], adapter), null);
  });

  it('picks the narrowest entry: an operation over an API, an API over a domain, a domain over *', () => {
    const everything = { domain: '*', to: 'https://staging.example' };
    const domain = { domain: 'communication', to: 'https://communication.example' };
    const api = { domain: 'communication', api: 'transcription-sessions', handler: () => {} };
    const operation = { operation: 'requestCredentials', to: 'https://adapter.example' };
    assert.equal(entryFor([everything, domain, api, operation], adapter), operation);
    assert.equal(entryFor([everything, domain, api], adapter), api);
    assert.equal(entryFor([everything, domain], adapter), domain);
    assert.equal(entryFor([everything], adapter), everything);
  });

  it('leaves in the page what an entry excepts', () => {
    const domain = { domain: 'communication', to: 'https://communication.example', except: [{ domain: 'communication', api: 'transcription-sessions' }] };
    assert.equal(entryFor([domain], adapter), null);
    assert.equal(entryFor([domain], transcripts), domain);
    const operations = { domain: '*', to: 'https://staging.example', except: [{ operation: 'requestCredentials' }, { domain: 'intake' }] };
    assert.equal(entryFor([operations], adapter), null);
    assert.equal(entryFor([operations], transcripts), operations);
  });

  it('finds an entry naming several operations by any of them', () => {
    const several = { operation: ['startStream', 'requestCredentials'], to: 'https://adapter.example' };
    assert.equal(entryFor([several], adapter), several);
    assert.equal(entryFor([several], transcripts), null);
  });
});

describe('entryName', () => {
  it('names an entry by what it covers', () => {
    assert.equal(entryName({ domain: 'communication', api: 'transcription-sessions' }), 'transcription-sessions');
    assert.equal(entryName({ operation: ['startStream', 'stopStream'] }), 'startStream, stopStream');
    assert.equal(entryName({ operation: 'claimTask' }), 'claimTask');
    assert.equal(entryName({ domain: '*' }), '*');
  });
});

describe('an environment with nothing mocked', () => {
  const env = { name: 'Production', routing: { type: 'env', entries: [] } };
  const mock = { name: 'dev-browser', routing: { type: 'mock', entries: [] } };
  // An API released for the environment: its one server, and the path it puts the API under.
  // A document released for the environment: its one server, the path it puts the API under, and its operations.
  const api = (id, domain, url, base, content = {}) => ({
    type: 'openapi', domain, protocols: ['http'],
    content: { servers: [{ url }], paths: { [`/${id}`]: { post: { operationId: id } } }, ...content },
    model: { servers: [{ url, base }], resources: [] },
  });
  const docs = [
    api('createApplication', 'intake', 'https://gateway.example.org/benefits/intake', '/benefits/intake'),
    api('startStream', 'communication', 'https://adapter.example.org', ''),
  ];

  it('sends each document\'s operations to its address in the environment\'s release', () => {
    const routing = routingInUse(docs, env);
    assert.deepEqual(routing.map((entry) => [entry.operation, destinationOf(entry), typeof entry.handler]), [
      [['createApplication'], 'https://gateway.example.org/benefits/intake', 'function'],
      [['startStream'], 'https://adapter.example.org', 'function'],
    ]);
    assert.equal(awayFrom(docs, env), 'https://gateway.example.org, https://adapter.example.org');
  });

  it('takes the environment\'s own routing when it mocks', () => {
    globalThis.BlueprintExplorer = { routing: [] };
    assert.deepEqual(routingInUse(docs, mock), []);
    assert.equal(awayFrom(docs, mock), null);
  });

  it('names nothing away when the addresses are this machine', () => {
    assert.equal(awayFrom([api('createApplication', 'intake', 'http://localhost:1080/intake', '/intake')], env), null);
  });

  it('takes the page\'s path for the API off, and sends only the headers the contract declares', async () => {
    const declaring = api('createCase', 'cases', 'https://gateway.example.org/benefits/cases', '/benefits/cases', {
      paths: { '/cases': { post: { operationId: 'createCase', parameters: [{ $ref: '#/components/parameters/Key' }] } } },
      components: {
        parameters: { Key: { name: 'Idempotency-Key', in: 'header' } },
        securitySchemes: { bearer: { type: 'http', scheme: 'bearer' }, key: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
      },
    });
    const [entry] = routingInUse([declaring], env);
    let sent;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => { sent = { url, headers: Object.fromEntries(init.headers) }; return new Response('{}'); };
    try {
      await entry.handler(new Request('http://mock.invalid/benefits/cases/cases', {
        method: 'POST',
        body: '{}',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'k1', Authorization: 'Bearer t', 'X-API-Key': 'a', 'X-Caller-Id': 'worker-1', 'X-Caller-Roles': 'caseworker' },
      }));
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.equal(sent.url, 'https://gateway.example.org/benefits/cases/cases');
    assert.deepEqual(Object.keys(sent.headers).sort(), ['authorization', 'content-type', 'idempotency-key', 'x-api-key']);
  });
});

describe('entries for one API with different matches', () => {
  const api = 'communication-transcription-sessions-adapter';
  const whisper = { api, match: { provider: 'whisper' }, handler: {} };

  it('are told apart by their match', () => {
    assert.equal(matchText(whisper), 'provider: whisper');
    assert.equal(matchText({ api }), '');
  });
});
