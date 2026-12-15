/**
 * The pipeline over a realistic contract set.
 *
 * Every other test in this package exercises one function. This one runs a
 * set of related documents — a spec, its examples, a composition, a ruleset,
 * a state machine, an AsyncAPI catalog, SLA types and a state's overlay —
 * through discover → generate → resolve → validate, and asserts what comes
 * out the far end.
 *
 * It exists because the defects this refactor turned up were all of a kind
 * that single-function tests cannot see: a derived view going stale between
 * passes, an overlay silently targeting nothing, a `$ref` bound that dropped
 * every cross-file reference. Each needed two stages disagreeing to show.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, generate, extract, build, validate } from '../../src/index.js';
import { release } from '../../src/browser.js';
import { ownFiles } from '../helpers/own-files.js';

const CONTRACTS = {
  'common/schemas/shared.yaml': {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: {
      Domain: { enum: ['intake'] },
      Address: { type: 'object', properties: { line1: { type: 'string' } } },
    },
  },

  'domains/intake/intake-openapi.yaml': {
    openapi: '3.1.0',
    info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
    paths: {
      '/applications': {
        get: { operationId: 'listApplications', responses: { 200: {} } },
        post: { operationId: 'createApplication', responses: { 201: {} } },
      },
      '/applications/{id}': {
        get: {
          operationId: 'getApplication',
          responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } } },
        },
      },
      '/applications/{id}/submit': {
        post: {
          operationId: 'submitApplication',
          'x-relationship': { type: 'state-machine-action', domain: 'intake', resource: 'Application', id: 'submit' },
          responses: { 200: {} },
        },
      },
    },
    servers: [
      { url: 'https://api.example.com' },
      { url: 'https://dev.example.com' },
    ],
    components: {
      examples: {
        Application1: { value: { id: 'a1', status: 'draft' } },
        Application2: { value: { id: 'a2', status: 'submitted' } },
      },
      schemas: {
        Application: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            status: { type: 'string', 'x-enum-source': 'states[].id' },
            slaTypeCode: { type: 'string', 'x-enum-source': 'slaTypes[].id' },
            address: { $ref: '../../common/schemas/shared.yaml#/$defs/Address' },
            contactEmail: { type: 'string', description: 'Where to write for help.' },
          },
        },
      },
    },
  },

  'domains/intake/intake-state-machine.yaml': {
    $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml',
    version: '1.0',
    domain: 'intake',
    apiSpec: 'intake-openapi.yaml',
    eventsSpec: 'intake-asyncapi.yaml',
    machines: [
      {
        object: 'Application',
        initialState: 'draft',
        states: [{ id: 'draft' }, { id: 'submitted' }],
        actions: [
          {
            id: 'submit',
            from: 'draft',
            to: 'submitted',
            steps: [{ emit: { event: 'submitted', data: {} } }],
          },
        ],
      },
    ],
  },

  'domains/intake/intake-asyncapi.yaml': {
    asyncapi: '3.0.0',
    info: { title: 'Intake Events', version: '1.0.0' },
    channels: { 'intake.application.submitted': { address: 'intake.application.submitted' } },
  },

  'domains/intake/intake-sla-types.yaml': {
    $schema: 'https://blueprint.codeforamerica.org/core/schemas/sla-types-schema.yaml',
    version: '1.0',
    domain: 'intake',
    slaTypes: [{ id: 'snap_standard', name: 'SNAP', duration: { amount: 30, unit: 'days' } }],
  },

  'domains/intake/intake-rules.yaml': {
    $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml',
    domain: 'intake',
    rulesets: {
      expedited: {
        inputs: { household: { type: 'object', properties: { income: { type: 'number' } } } },
        outputs: { type: 'object', properties: { eligible: { type: 'boolean' } } },
        facts: [{ path: 'eligible', expression: 'household.income < 150', type: { type: 'boolean' } }],
      },
    },
  },
};

// The set's settings, as its blueprint.yaml makes them.
const SETTINGS = { events: { source: 'https://dss.example.gov/' } };

const OVERLAY = {
  overlay: '1.0.0',
  info: { title: 'Test state overlay', version: '1.0.0' },
  extends: 'domains/intake/intake-openapi.yaml',
  actions: [
    {
      target: '$.info',
      description: 'Tag the owning team',
      update: { 'x-owner': 'state-team' },
    },
  ],
};

// Production's values.
const PRODUCTION = 'INTAKE_URL=https://api.example.com/intake\n';

let dir;
let docs;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'pipeline-'));
  for (const [relativePath, content] of Object.entries(CONTRACTS)) {
    const full = join(dir, relativePath);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, yaml.dump(content));
  }
  docs = ownFiles(dir).map(load);
});

after(() => rmSync(dir, { recursive: true, force: true }));

describe('discover and load', () => {
  test('finds every document and types each one', () => {
    const byType = Object.fromEntries(docs.map((d) => [d.relativePath, d.type]));
    assert.equal(byType['domains/intake/intake-openapi.yaml'], 'openapi');
    assert.equal(byType['domains/intake/intake-state-machine.yaml'], 'state-machine');
    assert.equal(byType['domains/intake/intake-asyncapi.yaml'], 'asyncapi');
    assert.equal(byType['domains/intake/intake-rules.yaml'], 'rules');
    assert.equal(byType['domains/intake/intake-sla-types.yaml'], 'sla-types');
    assert.equal(byType['common/schemas/shared.yaml'], 'schema');
  });

  test('every document knows its domain', () => {
    const spec = docs.find((d) => d.type === 'openapi');
    assert.equal(spec.domain, 'intake');
  });

  test('a state machine normalizes into a walkable tree', () => {
    const sm = docs.find((d) => d.type === 'state-machine');
    const [step] = sm.model.machines[0].actions[0].steps;
    assert.equal(step.kind, 'emit');
    assert.deepEqual(step.children, []);
  });
});

describe('generate', () => {
  test('a ruleset compiles to a graph that names itself', () => {
    const [{ path, graph }] = generate(docs, 'graph');
    assert.equal(path, 'domains/intake/intake-expedited-graph.yaml');
    assert.equal(graph.ruleset, 'expedited');
    assert.equal(graph.domain, 'intake');
    assert.ok(graph.inputs['$.household.income']);
  });

  test('examples group by the schema each record exemplifies', () => {
    const grouped = extract(docs, 'examples');
    assert.deepEqual(grouped.intake.Application.map((r) => r.data.id).sort(), ['a1', 'a2']);
  });

  test('what a contract set generates for itself is not a public artifact', () => {
    // the build adds these after the state's overlays; a caller that built them
    // itself would get the base contracts' version.
    for (const type of ['overlay', 'rules-api', 'events-asyncapi']) {
      assert.throws(() => generate(docs, type), new RegExp(`unknown artifact type "${type}"`));
    }
  });

  test('resolve adds them: a state machine action\'s endpoint is in the resolved API', () => {
    const spec = build(docs).docs.find((d) => d.type === 'openapi' && d.relativePath.endsWith('intake-openapi.yaml'));
    assert.ok(spec.content.paths['/applications/{id}/submit']?.post, Object.keys(spec.content.paths).join(', '));
  });
});

describe('extract', () => {
  test('finds the endpoint a state machine action generated', () => {
    const index = extract(docs, 'relationships');
    const { path, method } = index.get('state-machine-action:intake:Application:submit');
    assert.deepEqual({ path, method }, { path: '/applications/{id}/submit', method: 'post' });
  });
});

describe('resolve', () => {
  let resolved;

  before(() => {
    // The build, then its release for production, as blueprint-release does.
    const built = build(docs, { settings: SETTINGS, overlays: [OVERLAY] });
    const released = release(built.docs, { envFile: PRODUCTION });
    resolved = { ...released, applied: [...built.applied, ...released.applied] };
  });

  const spec = () => resolved.docs.find((d) => d.type === 'openapi').content;

  test('applies the state overlay', () => {
    assert.equal(spec().info['x-owner'], 'state-team');
  });

  test('injects enum values from the state machine and sla types', () => {
    const props = spec().components.schemas.Application.properties;
    assert.deepEqual(props.status.enum, ['draft', 'submitted']);
    assert.deepEqual(props.slaTypeCode.enum, ['snap_standard']);
    assert.ok('x-enum-source' in props.status, 'annotation kept beside the values');
  });

  test('gives a short-named emit its full type, and never prefixes an event type', () => {
    const machine = resolved.docs.find((d) => d.type === 'state-machine').content;
    const events = resolved.docs.find((d) => d.type === 'asyncapi').content;

    assert.equal(machine.machines[0].actions[0].steps[0].emit.type, 'intake.application.submitted');
    assert.ok('intake.application.submitted' in events.channels);
  });

  test('a generated event\'s example carries its type as its message names it', () => {
    const events = resolved.docs.find((d) => d.relativePath.endsWith('intake-events-asyncapi.yaml')).content;
    const created = Object.values(events.components.messages).find((m) => m.name === 'intake.application.created');
    assert.ok(created, Object.values(events.components.messages).map((m) => m.name).join(', '));
    assert.equal(created.examples[0].payload.type, 'intake.application.created');
  });

  test('the manifest says where the system\'s events are from', () => {
    assert.deepEqual(build(docs, { settings: SETTINGS, overlays: [OVERLAY] }).manifest.events, { source: 'https://dss.example.gov/' });
  });

  test('a build with no events.source has no events in its manifest', () => {
    assert.equal('events' in build(docs).manifest, false);
  });

  test('the build gives an API its address as a placeholder, and release fills it in', () => {
    assert.deepEqual(spec().servers, [{ url: 'https://api.example.com/intake' }]);
  });

  test("each ruleset's graph is in the build, beside its rules file, and validated", () => {
    const built = build(docs, { settings: SETTINGS, overlays: [OVERLAY] });
    const graph = built.docs.find((d) => d.type === 'graph');
    assert.equal(graph.relativePath, 'domains/intake/intake-expedited-graph.yaml');
    assert.deepEqual(graph.content, generate(built.docs.filter((d) => d !== graph), 'graph')[0].graph);
    assert.deepEqual(built.validation.results.find((r) => r.path === graph.path)?.errors, []);
  });

  test('a graph follows an overlay on its rules', () => {
    const raised = { overlay: '1.0.0', info: { title: 'Raise the limit', version: '1.0.0' }, 'x-domain': 'intake',
      actions: [{ target: '$.rulesets.expedited.facts[0]', update: { expression: 'household.income < 200' } }] };
    const graph = build(docs, { overlays: [raised] }).docs.find((d) => d.type === 'graph').content;
    assert.ok(JSON.stringify(graph).includes('household.income < 200'));
  });

  test('records what each pass did', () => {
    assert.ok(resolved.applied.length > 0, 'passes should report what they applied');
  });

  test('a resolved document reports its own state, not the one it was loaded with', () => {
    // The defect this guards: refs() and model() were fields computed at
    // load, so every pass after the first handed validate stale content.
    const machine = resolved.docs.find((d) => d.type === 'state-machine');
    const emitted = machine.model.machines[0].actions[0].steps[0];
    assert.equal(emitted.type, 'intake.application.submitted');
  });

  test('leaves documents no pass touched as the same object', () => {
    const before = docs.find((d) => d.type === 'sla-types');
    const after = resolved.docs.find((d) => d.type === 'sla-types');
    assert.equal(before, after);
  });
});

describe('validate', () => {
  test('checks the build and reports per document', () => {
    const resolved = build(docs);
    const result = validate(resolved.docs);

    assert.equal(typeof result.ok, 'boolean');
    assert.equal(result.results.length, resolved.docs.length);
    assert.ok(result.report.length > 0);

    for (const doc of resolved.docs) {
      assert.ok(
        result.results.some((r) => r.path === doc.path),
        `${doc.relativePath} appears in the report`
      );
    }
  });

  test('resolves a schema composed across files', () => {
    // The `$ref` bound regression: when cross-file refs were dropped, a
    // schema composed of a sibling's $defs looked like it had no properties
    // and every field reference against it was reported missing.
    const spec = docs.find((d) => d.type === 'openapi');
    const address = extract(docs, 'references')
      .find((r) => r.from === spec.path && r.ref.endsWith('shared.yaml#/$defs/Address'));
    assert.ok(address?.target.properties.line1, 'sibling schema resolved');
  });
});
