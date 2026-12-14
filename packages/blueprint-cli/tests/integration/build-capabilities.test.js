/**
 * Capabilities: what the framework provides beyond platform, which a contract
 * set includes by listing them in its blueprint.yaml's `capabilities`.
 *
 * Platform is infrastructure every set needs and always comes along; a
 * capability comes along only when asked for, so a set that does not use it
 * has none of its endpoints in its API, clients or docs. The unit is the
 * capability each framework file declares, not its domain.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = join(__dirname, '../../scripts/build.js');

/** A one-domain contract set, with a blueprint.yaml listing `capabilities` when given. */
function contractSet(capabilities) {
  const dir = mkdtempSync(join(tmpdir(), 'capabilities-'));
  mkdirSync(join(dir, 'domains/demo'), { recursive: true });
  writeFileSync(join(dir, 'domains/demo/demo-openapi.yaml'), [
    'openapi: 3.1.0',
    'info: { title: Demo, version: 1.0.0, x-domain: demo }',
    'servers: [{ url: "http://localhost:1080/demo" }]',
    'paths: {}',
    '',
  ].join('\n'));
  if (capabilities) {
    mkdirSync(join(dir, 'overlays'));
    writeFileSync(join(dir, 'blueprint.yaml'), `capabilities: [${capabilities.join(', ')}]\n`);
    // A set including a capability says what its polymorphic references may
    // name. This one has no resources, so each names something outside it.
    const outside = (schema, typeField, idField) => [
      `  - target: $.components.schemas.${schema}.properties.${typeField}`,
      '    update: { enum: [outside] }',
      `  - target: $.components.schemas.${schema}.properties.${idField}.x-relationship.discriminator`,
      '    update: { mapping: { outside: External } }',
    ];
    const subjectTypes = (domain, actions) => writeFileSync(join(dir, `overlays/subject-types-${domain}.yaml`), [
      "overlay: '1.0.0'",
      `info: { title: Subject types for ${domain}, version: 1.0.0 }`,
      `x-domain: ${domain}`,
      'actions:',
      ...actions,
      '',
    ].join('\n'));
    // The framework's examples use types this set doesn't, so they change too.
    const example = (target, value) => [`  - target: $.components.examples.${target}`, `    update: ${value}`];
    if (capabilities.includes('transcripts')) {
      subjectTypes('communication', [
        ...outside('TranscriptWritable', 'subjectType', 'subjectId'),
        ...example('TranscriptExample1.value.subjectType', 'outside'),
      ]);
    }
    if (capabilities.includes('suggestions')) {
      subjectTypes('decision-support', [
        ...outside('InformingSuggestionFields', 'subjectType', 'subjectId'),
        ...outside('SuggestionEvidence', 'sourceType', 'sourceId'),
        ...outside('SuggestionCommon', 'authorType', 'authorId'),
        ...example('SuggestionExample1.value.evidence[0].sourceType', 'outside'),
      ]);
    }
    // The framework leaves a suggestion's categories open, for the set to fill.
    if (capabilities.includes('suggestions')) {
      mkdirSync(join(dir, 'domains/decision-support'), { recursive: true });
      writeFileSync(join(dir, 'domains/decision-support/decision-support-registry-suggestion-categories.yaml'), [
        '$schema: https://blueprint.codeforamerica.org/core/schemas/registry-schema.yaml',
        'domain: decision-support',
        'type: suggestion-categories',
        'entries:',
        '  missing-income: { description: Income was mentioned that the record does not have. }',
        '',
      ].join('\n'));
    }
  }
  return dir;
}

function resolveSet(dir) {
  const out = join(dir, 'out');
  const blueprint = join(dir, 'blueprint.yaml');
  const args = [BUILD, `--spec=${existsSync(blueprint) ? blueprint : dir}`, `--out=${out}`];
  if (existsSync(join(dir, 'overlays'))) args.push(`--overlay=${join(dir, 'overlays')}`);
  return { out, ...spawnSync(process.execPath, args, { encoding: 'utf8' }) };
}

describe('capabilities', () => {
  test('a set listing none gets platform and no capability', () => {
    const dir = contractSet();
    try {
      const { out, status, stderr } = resolveSet(dir);
      assert.equal(status, 0, stderr);
      assert.ok(existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/platform/platform-events-openapi.yaml')), 'platform always comes along');
      assert.ok(!existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/communication')), 'transcripts were not asked for');
      assert.ok(!existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/decision-support')), 'suggestions were not asked for');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a set listing transcripts gets every file that declares it', () => {
    const dir = contractSet(['transcripts']);
    try {
      const { out, status, stderr } = resolveSet(dir);
      assert.equal(status, 0, stderr);
      for (const file of ['openapi', 'state-machine', 'config', 'config-schema', 'mock-data', 'registry-transcription-services']) {
        assert.ok(existsSync(join(out, `packages/@codeforamerica/blueprint-core/domains/communication/communication-transcripts-${file}.yaml`)), file);
      }
      assert.ok(existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/communication/communication-events-asyncapi.yaml')), 'its generated events come along, as communication\'s API\'s');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a set listing suggestions gets the decision-support files, and not transcripts', () => {
    const dir = contractSet(['suggestions']);
    try {
      const { out, status, stderr } = resolveSet(dir);
      assert.equal(status, 0, stderr);
      for (const file of ['openapi', 'state-machine']) {
        assert.ok(existsSync(join(out, `packages/@codeforamerica/blueprint-core/domains/decision-support/decision-support-suggestions-${file}.yaml`)), file);
      }
      assert.ok(existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/decision-support/decision-support-events-asyncapi.yaml')), 'its generated events, as decision-support\'s API\'s');
      assert.ok(!existsSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/communication')), 'transcripts were not asked for');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a set narrows who may accept a suggestion, and changes how long one waits, by overlay", () => {
    const dir = contractSet(['suggestions']);
    try {
      writeFileSync(join(dir, 'overlays/suggestions.yaml'), [
        "overlay: '1.0.0'",
        'info: { title: Suggestions, version: 1.0.0 }',
        'actions:',
        "  - target: $.machines[?(@.object == 'Suggestion')].actions[?(@.id == 'accept')].guards[0]",
        '    update: { actors: [admin], conditions: [callOnlyForAnOperation, sameOperation] }',
        "  - target: $.machines[?(@.object == 'Suggestion')].on[?(@.type == 'decision-support.suggestion.created')].steps[0].then[0].set",
        '    update: { field: expiresAt, value: $now+P3D }',
        '',
      ].join('\n'));
      const { out, status, stderr } = resolveSet(dir);
      assert.equal(status, 0, stderr);
      const resolved = readFileSync(join(out, 'packages/@codeforamerica/blueprint-core/domains/decision-support/decision-support-suggestions-state-machine.yaml'), 'utf8');
      const [machine] = yaml.load(resolved).machines;
      const accept = machine.actions.find((action) => action.id === 'accept');
      assert.deepEqual(accept.guards[0].actors, ['admin']);
      const created = machine.on.find((entry) => entry.type.endsWith('decision-support.suggestion.created'));
      assert.equal(created.steps[0].then[0].set.value, '$now+P3D');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a domain name is not a capability: listing communication is refused, with the capabilities there are', () => {
    const dir = contractSet(['communication']);
    try {
      const { status, stderr } = resolveSet(dir);
      assert.notEqual(status, 0);
      assert.match(stderr, /capabilities in .*blueprint\.yaml names "communication", which the framework does not provide\. Available: suggestions, transcripts\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
