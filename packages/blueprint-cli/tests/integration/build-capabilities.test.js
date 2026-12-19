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
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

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

  test('a domain name is not a capability: listing communication is refused, with the capabilities there are', () => {
    const dir = contractSet(['communication']);
    try {
      const { status, stderr } = resolveSet(dir);
      assert.notEqual(status, 0);
      assert.match(stderr, /capabilities in .*blueprint\.yaml names "communication", which the framework does not provide\. Available: transcripts\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
