/**
 * Choosing part of a contract set that stands on its own: what it
 * references, platform by use, the scenarios that fit, and left-out types
 * made External.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { detectType } from '../../src/contract-types.js';
import { selectDocs } from '../../src/select.js';
import { build } from '../../src/build.js';
import { polymorphicReferenceErrors } from '../../src/validator/polymorphic-validator.js';

const set = (tree) => Object.entries(tree).map(([relativePath, content]) => toDoc({ relativePath, type: detectType(relativePath, content), content }));
const paths = (docs) => docs.map((doc) => doc.relativePath).sort();

const openapi = (domain, schemas, extra = {}) => ({
  openapi: '3.1.0',
  info: { title: domain, version: '1.0.0', 'x-domain': domain, ...extra },
  paths: Object.fromEntries(Object.keys(schemas).map((name) => [`/${name.toLowerCase()}s/{id}`, { get: { operationId: `get${name}`, responses: { 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } } } }])),
  components: { schemas },
});

const TREE = {
  'domains/intake/intake-openapi.yaml': openapi('intake', { Interview: { type: 'object', properties: { id: { type: 'string' } } } }),
  'domains/communication/communication-transcripts-openapi.yaml': openapi('communication', {
    Transcript: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        subjectType: { type: 'string', enum: ['interview', 'call'] },
        subjectId: { type: 'string', 'x-relationship': { resource: 'Polymorphic', discriminator: { propertyName: 'subjectType', mapping: { interview: { resource: 'Interview', domain: 'intake' }, call: 'External' } } } },
        speaker: { $ref: '../../schemas/enums.yaml#/$defs/Speaker' },
      },
    },
  }, { 'x-capability': 'transcripts' }),
  'domains/communication/communication-transcripts-events-asyncapi.yaml': {
    asyncapi: '3.0.0', info: { title: 'Transcript events', version: '1.0.0', 'x-domain': 'communication', 'x-capability': 'transcripts' }, channels: {},
  },
  'domains/communication/communication-transcripts-socket-asyncapi.yaml': {
    asyncapi: '3.0.0', info: { title: 'Socket', version: '1.0.0', 'x-domain': 'communication', 'x-capability': 'transcripts' },
    servers: { local: { host: 'localhost:1080', protocol: 'ws' } }, channels: {},
  },
  'domains/communication/communication-transcripts-state-machine.yaml': {
    $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml', domain: 'communication', capability: 'transcripts',
    machines: [{ object: 'Transcript', timers: [{ id: 'idle' }], states: [] }],
  },
  'schemas/enums.yaml': { $defs: { Speaker: { type: 'string' } } },
  'domains/platform/platform-events-openapi.yaml': openapi('platform', { Event: { type: 'object' } }),
  'domains/platform/platform-timers-asyncapi.yaml': { asyncapi: '3.0.0', info: { title: 'Timers', version: '1.0.0', 'x-domain': 'platform' }, channels: {} },
  'domains/platform/platform-registries-openapi.yaml': openapi('platform', { Registry: { type: 'object' } }),
  'scenarios/transcription.arazzo.yaml': {
    arazzo: '1.0.1', info: { title: 'Transcription', version: '1.0.0', 'x-domain': 'communication' },
    sourceDescriptions: [{ name: 'transcripts', url: '../domains/communication/communication-transcripts-openapi.yaml', type: 'openapi' }], workflows: [],
  },
  'scenarios/interview.arazzo.yaml': {
    arazzo: '1.0.1', info: { title: 'Interview', version: '1.0.0', 'x-domain': 'communication' },
    sourceDescriptions: [
      { name: 'intake', url: '../domains/intake/intake-openapi.yaml', type: 'openapi' },
      { name: 'transcripts', url: '../domains/communication/communication-transcripts-openapi.yaml', type: 'openapi' },
    ], workflows: [],
  },
};

describe('selectDocs', () => {
  const docs = set(TREE);

  test('keeps a capability, what it references, the platform parts it uses, and the scenarios that fit', () => {
    assert.deepEqual(paths(selectDocs(docs, { capabilities: ['transcripts'] })), [
      'domains/communication/communication-transcripts-events-asyncapi.yaml',
      'domains/communication/communication-transcripts-openapi.yaml',
      'domains/communication/communication-transcripts-socket-asyncapi.yaml',
      'domains/communication/communication-transcripts-state-machine.yaml',
      'domains/platform/platform-events-openapi.yaml',
      'domains/platform/platform-timers-asyncapi.yaml',
      'scenarios/transcription.arazzo.yaml',
      'schemas/enums.yaml',
    ]);
  });

  test('brings no part of platform nothing uses', () => {
    assert.deepEqual(paths(selectDocs(docs, { domains: ['intake'] })), ['domains/intake/intake-openapi.yaml']);
  });

  test('a registry brings the platform registries API, which serves it', () => {
    const withRegistry = set({
      ...TREE,
      'domains/intake/intake-registry-terms.yaml': { $schema: 'https://blueprint.codeforamerica.org/core/schemas/registry-schema.yaml', version: '1.0.0', domain: 'intake', type: 'terms', entries: {} },
    });
    assert.ok(paths(selectDocs(withRegistry, { domains: ['intake'] })).includes('domains/platform/platform-registries-openapi.yaml'));
  });

  test('a scenario never widens the choice: one calling intake is left out until intake is chosen', () => {
    assert.ok(!paths(selectDocs(docs, { capabilities: ['transcripts'] })).includes('scenarios/interview.arazzo.yaml'));
    assert.ok(paths(selectDocs(docs, { capabilities: ['transcripts'], domains: ['intake'] })).includes('scenarios/interview.arazzo.yaml'));
  });

  test('maps a type whose resource was left out to External, so the part validates on its own', () => {
    const part = selectDocs(docs, { capabilities: ['transcripts'] });
    const transcripts = part.find((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml'));
    const { mapping } = transcripts.content.components.schemas.Transcript.properties.subjectId['x-relationship'].discriminator;
    assert.deepEqual(mapping, { call: 'External', interview: 'External' });
    assert.equal(polymorphicReferenceErrors({ docs: part }).length, 0);
    // The set it came from is unchanged.
    assert.deepEqual(docs.find((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml')).content.components.schemas.Transcript.properties.subjectId['x-relationship'].discriminator.mapping, { interview: { resource: 'Interview', domain: 'intake' }, call: 'External' });
  });

  test('maps a relationship in an event\'s payload to External too, when its resource was left out', () => {
    const events = 'domains/communication/communication-transcripts-events-asyncapi.yaml';
    const withLink = set({
      ...TREE,
      [events]: {
        ...TREE[events],
        components: { schemas: { TranscriptCreated: { type: 'object', properties: { interviewId: { type: 'string', 'x-relationship': { domain: 'intake', resource: 'Interview' } } } } } },
      },
    });
    const part = selectDocs(withLink, { capabilities: ['transcripts'] });
    const kept = part.find((doc) => doc.relativePath === events);
    assert.equal(kept.content.components.schemas.TranscriptCreated.properties.interviewId['x-relationship'].resource, 'External');
  });

  test('keeps a schema file of the set a kept document\'s $schema names', () => {
    const withConfig = set({
      ...TREE,
      'domains/intake/intake-config.yaml': { $schema: './intake-config-schema.yaml', domain: 'intake' },
      'domains/intake/intake-config-schema.yaml': { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' },
    });
    assert.ok(paths(selectDocs(withConfig, { domains: ['intake'] })).includes('domains/intake/intake-config-schema.yaml'));
  });

  test('keeps the type as it is when its resource was kept', () => {
    const part = selectDocs(docs, { capabilities: ['transcripts'], domains: ['intake'] });
    const transcripts = part.find((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml'));
    assert.deepEqual(transcripts.content.components.schemas.Transcript.properties.subjectId['x-relationship'].discriminator.mapping, { interview: { resource: 'Interview', domain: 'intake' }, call: 'External' });
  });

  test('a name the set doesn\'t declare is an error listing the ones it does', () => {
    assert.throws(() => selectDocs(docs, { capabilities: ['transcript'] }), /No document declares the capability transcript\. The set's capabilities: transcripts/);
    assert.throws(() => selectDocs(docs, { domains: ['intkae'] }), /No document declares the domain intkae\. The set's domains: communication, intake, platform/);
  });
});

describe('selectDocs, an API a kept one calls', () => {
  const calling = set({
    ...TREE,
    'domains/intake/intake-state-machine.yaml': {
      $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml', domain: 'intake',
      machines: [{ object: 'Interview', states: [], procedures: [{ id: 'flag', steps: [{ call: { operationId: 'getTranscript' } }, { call: 'notify' }] }] }],
    },
  });

  test('brings its contract with every operation answered outside, and none of its behavior', () => {
    const part = selectDocs(calling, { domains: ['intake'] });
    const transcripts = part.find((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml'));
    assert.ok(transcripts, 'the called API comes along');
    for (const pathItem of Object.values(transcripts.content.paths)) {
      assert.deepEqual(pathItem.get['x-relationship'], { type: 'external' });
    }
    assert.ok(!part.some((doc) => doc.type === 'state-machine' && doc.domain === 'communication'), 'not its state machine');
  });

  test('leaves the API as it is when it was chosen too', () => {
    const transcripts = selectDocs(calling, { domains: ['intake'], capabilities: ['transcripts'] }).find((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml'));
    assert.equal(Object.values(transcripts.content.paths)[0].get['x-relationship'], undefined);
  });

  test('keeps no scenario that calls it, which would only meet 501s', () => {
    assert.ok(!paths(selectDocs(calling, { domains: ['intake'] })).includes('scenarios/transcription.arazzo.yaml'));
  });
});

test('build takes no apis: it chooses by domain or capability', () => {
  assert.throws(() => build([], { apis: ['intake'] }), /build no longer takes apis\. Choose with domains or capabilities\./);
});

describe('resolve, choosing', () => {
  const docs = set(TREE);

  test('keeps only what was chosen, as its last pass, and says so', () => {
    const result = build(docs, { capabilities: ['transcripts'] });
    assert.ok(result.docs.some((doc) => doc.relativePath?.endsWith('/communication-transcripts-openapi.yaml')));
    assert.ok(!result.docs.some((doc) => doc.domain === 'intake'));
    assert.ok(result.applied.some((line) => /^Kept \d+ of \d+ documents: capability transcripts/.test(line)));
  });

  test('keeps the whole set when nothing is chosen', () => {
    assert.equal(build(docs).docs.length, build(docs, { domains: [], capabilities: [] }).docs.length);
    assert.ok(build(docs).docs.some((doc) => doc.domain === 'intake'));
  });

  test("follows a ref to a package file's URL, to wherever the set has the file", () => {
    const FRAMEWORK = 'packages/@codeforamerica/blueprint-core';
    const canonical = set({
      'domains/intake/intake-openapi.yaml': openapi('intake', { Interview: { type: 'object', properties: { kind: { $ref: 'https://blueprint.codeforamerica.org/core/defs/enums.yaml#/$defs/Kind' } } } }),
      [`${FRAMEWORK}/defs/enums.yaml`]: { $defs: { Kind: { type: 'string' } } },
      [`${FRAMEWORK}/schemas/unused.yaml`]: { $defs: {} },
    }).map((doc) => (doc.relativePath.startsWith(FRAMEWORK)
      ? toDoc({ ...doc, url: `https://blueprint.codeforamerica.org/core/${doc.relativePath.slice(FRAMEWORK.length + 1)}` })
      : doc));
    assert.deepEqual(paths(selectDocs(canonical, { domains: ['intake'] })), ['domains/intake/intake-openapi.yaml', `${FRAMEWORK}/defs/enums.yaml`]);
  });
});
