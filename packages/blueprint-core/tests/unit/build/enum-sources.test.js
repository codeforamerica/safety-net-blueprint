/**
 * Unit tests for build/enum-sources.js
 *
 * A schema field declares that its permitted values come from a behavioral
 * contract rather than repeating them. Ported from the CLI's parseEnumSource,
 * findEnumSources, buildEnumSourceIndex and applyEnumSourceInjections tests,
 * restated against the pass API — the index and the scan are internal to it.
 */

import { valueList } from '../../../src/schema-values.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { injectEnumSources } from '../../../src/build/enum-sources.js';
import { doc } from '../../helpers/docs.js';

const slaTypes = (entries) => doc(
  { slaTypes: entries },
  { relativePath: 'domains/intake/intake-sla-types.yaml', type: 'sla-types' }
);

const stateMachine = (content) => doc(
  content,
  { relativePath: 'domains/intake/intake-state-machine.yaml', type: 'state-machine' }
);

const spec = (content) => doc(
  content,
  { relativePath: 'domains/intake/intake-openapi.yaml', type: 'openapi' }
);

/** The annotated field, after the pass. */
const field = (result) =>
  result.docs.find((d) => d.type === 'openapi').content.components.schemas.Application.properties.status;

const specWith = (annotation) => spec({
  openapi: '3.1.0',
  components: { schemas: { Application: { properties: { status: { type: 'string', 'x-enum-source': annotation } } } } },
});

describe('injectEnumSources', () => {
  test('injects sla type ids and keeps the annotation beside them', () => {
    const result = injectEnumSources([
      slaTypes([{ id: 'snap_standard' }, { id: 'medicaid_standard' }]),
      specWith('slaTypes[].id'),
    ]);

    assert.deepEqual(field(result).enum, ['snap_standard', 'medicaid_standard']);
    assert.equal(field(result)['x-enum-source'], 'slaTypes[].id');
    assert.equal(field(result).type, 'string');
  });

  test('a definition named x-enum-source, as the framework names each extension\'s, is a name, not an annotation', () => {
    const definitions = { 'x-enum-source': { oneOf: [{ type: 'string' }] } };
    const result = injectEnumSources([
      slaTypes([{ id: 'snap_standard' }]),
      doc({ $schema: 'https://json-schema.org/draft/2020-12/schema', $defs: definitions }, { relativePath: 'defs/extensions.yaml', type: 'schema' }),
    ]);
    const $defs = result.docs.find((d) => d.relativePath === 'defs/extensions.yaml').content.$defs;
    assert.deepEqual($defs['x-enum-source'], { oneOf: [{ type: 'string' }] });
  });

  test('injects state ids from the machines[] form', () => {
    const result = injectEnumSources([
      stateMachine({ machines: [{ object: 'Application', states: [{ id: 'draft' }, { id: 'submitted' }] }] }),
      specWith('states[].id'),
    ]);

    assert.deepEqual(field(result).enum, ['draft', 'submitted']);
  });

  test('injects state ids from the top-level states form', () => {
    // Some machines declare states at the document level rather than under a
    // machine; both feed the flat `states` key.
    const result = injectEnumSources([
      stateMachine({ states: [{ id: 'open' }, { id: 'closed' }] }),
      specWith('states[].id'),
    ]);

    assert.deepEqual(field(result).enum, ['open', 'closed']);
  });

  test('the string form takes every machine\'s states', () => {
    const result = injectEnumSources([
      stateMachine({
        machines: [
          { object: 'Application', states: [{ id: 'draft' }] },
          { object: 'Member', states: [{ id: 'active' }] },
        ],
      }),
      specWith('states[].id'),
    ]);

    assert.deepEqual(field(result).enum, ['draft', 'active']);
  });

  test('the object form scopes to one machine', () => {
    const result = injectEnumSources([
      stateMachine({
        machines: [
          { object: 'Application', states: [{ id: 'draft' }, { id: 'submitted' }] },
          { object: 'Member', states: [{ id: 'active' }] },
        ],
      }),
      specWith({ source: 'states[].id', machine: 'Member' }),
    ]);

    assert.deepEqual(field(result).enum, ['active']);
  });

  test('reaches an annotation nested inside allOf', () => {
    // Composed schemas put them here, which a top-level-only scan would miss.
    const result = injectEnumSources([
      slaTypes([{ id: 'snap_standard' }]),
      spec({
        components: {
          schemas: {
            Application: {
              allOf: [
                { $ref: '#/components/schemas/ApplicationWritable' },
                { properties: { slaTypeCode: { 'x-enum-source': 'slaTypes[].id' } } },
              ],
            },
          },
        },
      }),
    ]);

    const composed = result.docs.find((d) => d.type === 'openapi').content
      .components.schemas.Application.allOf[1].properties.slaTypeCode;
    assert.deepEqual(composed.enum, ['snap_standard']);
  });

  // ---------------------------------------------------------------------------
  // Annotations that cannot be resolved
  //
  // Each stops the build: a field meant to have a fixed list and left open
  // would accept anything, far from the cause.
  // ---------------------------------------------------------------------------

  test('an unknown machine name stops the build', () => {
    assert.throws(() => injectEnumSources([
      stateMachine({ machines: [{ object: 'Application', states: [{ id: 'draft' }] }] }),
      specWith({ source: 'states[].id', machine: 'Nonexistent' }),
    ]), /machine: Nonexistent/);
  });

  test('a collection with no values stops the build', () => {
    assert.throws(() => injectEnumSources([
      slaTypes([{ id: 'snap_standard' }]),
      specWith('states[].id'),
    ]), /no values found for "states"/);
  });

  test('invalid source syntax stops the build', () => {
    assert.throws(() => injectEnumSources([slaTypes([{ id: 'snap_standard' }]), specWith('not valid syntax')]), /invalid syntax/);
  });

  test('an object form with no source stops the build', () => {
    assert.throws(() => injectEnumSources([slaTypes([{ id: 'snap_standard' }]), specWith({ machine: 'Application' })]), /no source given/);
  });

  test('the error names the document of each annotation, every one listed', () => {
    const other = doc(
      { $defs: { Review: { properties: { status: { type: 'string', 'x-enum-source': 'states[].id' } } } } },
      { relativePath: 'domains/intake/intake-schema.yaml', type: 'schema' }
    );
    assert.throws(() => injectEnumSources([slaTypes([{ id: 'snap_standard' }]), specWith('states[].id'), other]),
      (error) => /intake-openapi\.yaml/.test(error.message) && /intake-schema\.yaml/.test(error.message));
  });

  test('a key of that name in a document holding no schemas is not an annotation', () => {
    // A registry of patterns can have an entry called x-enum-source.
    const patterns = doc(
      { domain: 'platform', type: 'patterns', entries: { 'x-enum-source': { description: 'Values from another contract' } } },
      { relativePath: 'domains/platform/platform-registry-patterns.yaml', type: 'registry' }
    );
    const result = injectEnumSources([patterns]);
    assert.equal(result.docs[0], patterns);
  });

  // ---------------------------------------------------------------------------
  // Pass contract
  // ---------------------------------------------------------------------------

  test('a document with no annotations is returned unchanged', () => {
    const untouched = spec({ openapi: '3.1.0', paths: {} });
    const result = injectEnumSources([slaTypes([{ id: 'snap_standard' }]), untouched]);

    assert.equal(result.docs[1], untouched);
    assert.deepEqual(result.applied, []);
  });

  test('reports how many enums it injected, per document', () => {
    const result = injectEnumSources([
      slaTypes([{ id: 'snap_standard' }]),
      spec({
        components: {
          schemas: {
            Application: { properties: { status: { 'x-enum-source': 'slaTypes[].id' } } },
            Member: { properties: { status: { 'x-enum-source': 'slaTypes[].id' } } },
          },
        },
      }),
    ]);

    assert.equal(result.applied.length, 1);
    assert.match(result.applied[0], /Injected 2 enum\(s\).*intake-openapi\.yaml/);
  });

  test('entries without an id are skipped', () => {
    const result = injectEnumSources([
      slaTypes([{ id: 'snap_standard' }, { name: 'no id here' }, { id: 'medicaid_standard' }]),
      specWith('slaTypes[].id'),
    ]);

    assert.deepEqual(field(result).enum, ['snap_standard', 'medicaid_standard']);
  });
});

describe('injectEnumSources — the domains the set defines', () => {
  const declaring = (relativePath, type, domain) => doc(
    type === 'openapi' || type === 'asyncapi'
      ? { [type]: '3.0.0', info: { title: domain, version: '1.0.0', 'x-domain': domain } }
      : { domain },
    { relativePath, type, domain }
  );

  const enums = doc(
    { $defs: { Domain: { type: 'string', 'x-enum-source': 'domains' } } },
    { relativePath: 'base/schemas/enums.yaml', type: 'schema' }
  );

  const domainEnum = (result) =>
    result.docs.find((d) => d.relativePath === 'base/schemas/enums.yaml').content.$defs.Domain;

  test('every domain an OpenAPI, AsyncAPI or rules document declares, sorted', () => {
    const result = injectEnumSources([
      declaring('domains/workflow/workflow-openapi.yaml', 'openapi', 'workflow'),
      declaring('domains/intake/intake-asyncapi.yaml', 'asyncapi', 'intake'),
      declaring('domains/screening/screening-rules.yaml', 'rules', 'screening'),
      enums,
    ]);

    assert.deepEqual(domainEnum(result).enum, ['intake', 'screening', 'workflow']);
    assert.equal(domainEnum(result)['x-enum-source'], 'domains');
  });

  test('a document that only attaches to a domain adds none', () => {
    // A misspelled domain on mock data must not become a value of the enum;
    // validation reports it instead.
    const result = injectEnumSources([
      declaring('domains/intake/intake-openapi.yaml', 'openapi', 'intake'),
      declaring('domains/intake/intake-mock-data.yaml', 'mock-data', 'intkae'),
      enums,
    ]);

    assert.deepEqual(domainEnum(result).enum, ['intake']);
  });

  test('a set defining no domain stops the build', () => {
    assert.throws(() => injectEnumSources([enums]), /no OpenAPI, AsyncAPI or rules document declares a domain/);
  });

  test('a set defining domains but nothing else to draw on still stops where one is missing', () => {
    assert.throws(() => injectEnumSources([
      declaring('domains/intake/intake-openapi.yaml', 'openapi', 'intake'),
      doc({ $defs: { Status: { type: 'string', 'x-enum-source': 'slaTypes[].id' } } },
        { relativePath: 'common/schemas/status.yaml', type: 'schema' }),
    ]), /no values found for "slaTypes"/);
  });
});

describe('injectEnumSources — states named without a machine', () => {
  test('come from the annotated document\'s own domain, whichever state machine was read last', () => {
    // A set's workflow machine, then a framework machine in another domain
    // read after it. The workflow schema names no machine, and must still get
    // workflow's states.
    const workflow = doc(
      { domain: 'workflow', machines: [{ object: 'Task', states: [{ id: 'pending' }, { id: 'completed' }] }] },
      { relativePath: 'domains/workflow/workflow-state-machine.yaml', type: 'state-machine' }
    );
    const transcripts = doc(
      { domain: 'platform', machines: [{ object: 'Transcript', states: [{ id: 'recording' }, { id: 'closed' }] }] },
      { relativePath: 'base/domains/platform/platform-transcripts-state-machine.yaml', type: 'state-machine' }
    );
    const schema = doc(
      { domain: 'workflow', $defs: { Task: { properties: { status: { type: 'string', 'x-enum-source': 'states[].id' } } } } },
      { relativePath: 'domains/workflow/workflow-schema.yaml', type: 'schema' }
    );

    const result = injectEnumSources([workflow, transcripts, schema]);
    const status = result.docs.find((d) => d.relativePath === 'domains/workflow/workflow-schema.yaml').content.$defs.Task.properties.status;
    assert.deepEqual(status.enum, ['pending', 'completed']);
  });
});

describe('injectEnumSources — by domain', () => {
  // Two domains each have a machine for Review, and only one has SLA types.
  const machine = (domain, states) => doc(
    { domain, machines: [{ object: 'Review', states: states.map((id) => ({ id })) }] },
    { relativePath: `domains/${domain}/${domain}-state-machine.yaml`, type: 'state-machine' }
  );
  const schema = (domain, annotation) => doc(
    { domain, $defs: { Review: { properties: { status: { type: 'string', 'x-enum-source': annotation } } } } },
    { relativePath: `domains/${domain}/${domain}-schema.yaml`, type: 'schema' }
  );
  const status = (result, domain) => result.docs.find((d) => d.relativePath === `domains/${domain}/${domain}-schema.yaml`).content.$defs.Review.properties.status;

  test('a machine named is the annotated document\'s own domain\'s', () => {
    const result = injectEnumSources([
      machine('intake', ['open', 'decided']),
      machine('appeals', ['filed', 'heard']),
      schema('intake', { source: 'states[].id', machine: 'Review' }),
    ]);
    assert.deepEqual(status(result, 'intake').enum, ['open', 'decided']);
  });

  test('a domain with none of its own takes no other domain\'s, and stops the build', () => {
    assert.throws(() => injectEnumSources([
      machine('intake', ['open', 'decided']),
      doc({ domain: 'intake', slaTypes: [{ id: 'snap_standard' }] }, { relativePath: 'domains/intake/intake-sla-types.yaml', type: 'sla-types' }),
      schema('appeals', 'slaTypes[].id'),
    ]), /no values found for "slaTypes".*appeals-schema\.yaml/);
  });
});

describe('injectEnumSources — registry source', () => {
  const registry = (relativePath, type, ids) => doc(
    { type, domain: 'communication', entries: Object.fromEntries(ids.map((id) => [id, { description: id }])) },
    { relativePath, type: 'registry' }
  );

  const api = doc(
    { info: { 'x-domain': 'communication' }, components: { schemas: { TranscriptWritable: { properties: { provider: { type: 'string', 'x-enum-source': { registry: 'transcription-services' } } } } } } },
    { relativePath: 'base/domains/communication/communication-transcripts-openapi.yaml', type: 'openapi' }
  );

  const providers = (result) => result.docs
    .find((d) => d.type === 'openapi').content.components.schemas.TranscriptWritable.properties.provider;

  test('pools the entry ids of every registry of the type, sorted', () => {
    // The framework's providers, and a state's own in a file of its own.
    const result = injectEnumSources([
      registry('base/domains/communication/communication-transcripts-registry-transcription-services.yaml', 'transcription-services', ['elevenlabs-scribe', 'aws-transcribe']),
      registry('domains/communication/state-registry-transcription-services.yaml', 'transcription-services', ['state-vendor']),
      api,
    ]);

    assert.deepEqual(valueList(providers(result)), ['aws-transcribe', 'elevenlabs-scribe', 'state-vendor']);
    assert.deepEqual(providers(result)['x-enum-source'], { registry: 'transcription-services' });
  });

  test('writes each value with its entry\'s title and description, as JSON Schema describes values', () => {
    const titled = doc(
      { type: 'transcription-services', domain: 'communication', entries: { 'aws-transcribe': { title: 'Amazon Transcribe', description: 'Streaming.', region: 'us-east-1' } } },
      { relativePath: 'a-registry-transcription-services.yaml', type: 'registry' }
    );
    const provider = providers(injectEnumSources([titled, api]));
    assert.deepEqual(provider.oneOf, [{ const: 'aws-transcribe', title: 'Amazon Transcribe', description: 'Streaming.' }], 'not its other fields');
    assert.equal(provider.enum, undefined);
  });

  test('takes only the named type', () => {
    const result = injectEnumSources([
      registry('a-registry-transcription-services.yaml', 'transcription-services', ['aws-transcribe']),
      registry('a-registry-policies.yaml', 'policies', ['snap-clock']),
      api,
    ]);
    assert.deepEqual(valueList(providers(result)), ['aws-transcribe']);
  });

  test('another domain\'s registry of the type is not this one\'s', () => {
    const intake = doc(
      { type: 'transcription-services', domain: 'intake', entries: { 'intake-only': { description: 'x' } } },
      { relativePath: 'domains/intake/intake-registry-transcription-services.yaml', type: 'registry' }
    );
    const result = injectEnumSources([
      registry('a-registry-transcription-services.yaml', 'transcription-services', ['aws-transcribe']),
      intake,
      api,
    ]);
    assert.deepEqual(valueList(providers(result)), ['aws-transcribe']);
  });

  test('a type no registry declares stops the build', () => {
    assert.throws(() => injectEnumSources([registry('a-registry-policies.yaml', 'policies', ['snap-clock']), api]),
      /no registry of type "transcription-services"/);
  });

  test('a registry declared with no entries, for the set to fill, allows no value', () => {
    const result = injectEnumSources([registry('a-registry-transcription-services.yaml', 'transcription-services', []), api]);
    assert.deepEqual(providers(result).not, {});
    assert.equal(providers(result).enum, undefined);
    assert.deepEqual(providers(result)['x-enum-source'], { registry: 'transcription-services' });
  });
});
