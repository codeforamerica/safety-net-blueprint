/**
 * A package's own type of contract: a schema the package ships, which a
 * contract names by URL in $schema. The build checks the contract against it,
 * and the contract belongs to a domain another document defines.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import yaml from 'js-yaml';
import { discover, load, validate } from '../../../src/index.js';

const PROFILE = 'https://example.org/assistant/assistant-profile-schema.yaml';

let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'custom-types-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

/** A set whose package declares the assistant profile type, with `profile` as a contract of it. */
function set(name, profile) {
  const root = join(dir, name);
  const files = {
    'package.json': JSON.stringify({ name: 'assistant', version: '1.0.0' }),
    'blueprint.yaml': yaml.dump({ sources: ['contracts'], url: 'https://example.org/assistant/' }),
    'contracts/assistant-profile-schema.yaml': yaml.dump({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'Assistant profile',
      type: 'object',
      required: ['name', 'instructions'],
      properties: {
        $schema: { type: 'string' },
        domain: { type: 'string' },
        name: { type: 'string' },
        instructions: { type: 'string' },
        tools: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    }),
    'contracts/domains/intake/intake-openapi.yaml': yaml.dump({
      openapi: '3.1.0', info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' }, paths: {},
    }),
    'contracts/domains/intake/interview-helper.yaml': yaml.dump({ $schema: PROFILE, ...profile }),
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return discover(join(root, 'blueprint.yaml')).map(load);
}

const errorsOf = (docs) => validate(docs).results
  .filter((r) => r.path.endsWith('interview-helper.yaml'))
  .flatMap((r) => r.errors.map((e) => `${e.rule}: ${e.message}`));

describe("a package's own type of contract", () => {
  test('is custom', () => {
    const helper = set('typed', { domain: 'intake', name: 'Interview helper', instructions: 'Ask about everyone in the household.' })
      .find((doc) => doc.relativePath.endsWith('interview-helper.yaml'));
    assert.equal(helper.type, 'custom');
  });

  test('passes when it matches the schema it names', () => {
    assert.deepEqual(errorsOf(set('valid', { domain: 'intake', name: 'Interview helper', instructions: 'Ask about everyone in the household.' })), []);
  });

  test('is an error where it does not', () => {
    const errors = errorsOf(set('invalid', { domain: 'intake', name: 'Interview helper' }));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^schema-conformance: .*must have required property 'instructions'/);
  });

  test('belongs to a domain another document defines', () => {
    const errors = errorsOf(set('nowhere', { domain: 'scheduling', name: 'Interview helper', instructions: 'Ask.' }));
    assert.ok(errors.some((e) => e.startsWith('undefined-domain:')), errors.join('\n'));
  });

  test('declares the domain it belongs to', () => {
    const errors = errorsOf(set('none', { name: 'Interview helper', instructions: 'Ask.' }));
    assert.ok(errors.some((e) => e.startsWith('missing-domain:')), errors.join('\n'));
  });
});

describe("a package's schema that extends one of the framework's", () => {
  /** A set whose package's schema for a kind of registry extends the framework's registry schema. */
  function registrySet(name, extend) {
    const root = join(dir, name);
    const files = {
      'package.json': JSON.stringify({ name: 'permits', version: '1.0.0' }),
      'blueprint.yaml': yaml.dump({ sources: ['contracts'], url: 'https://example.org/permits/' }),
      'contracts/schemas/fee-schedule-schema.yaml': yaml.dump({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        ...(extend ? { allOf: [{ $ref: 'https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml' }] } : {}),
        properties: { entries: { additionalProperties: { required: ['amount'] } } },
      }),
      'contracts/domains/permits/permits-openapi.yaml': yaml.dump({
        openapi: '3.1.0', info: { title: 'Permits', version: '1.0.0', 'x-domain': 'permits' }, paths: {},
      }),
      'contracts/domains/permits/permits-fees.yaml': yaml.dump({
        $schema: 'https://example.org/permits/schemas/fee-schedule-schema.yaml',
        domain: 'permits', type: 'fee-schedule', entries: { filing: { amount: 25 } },
      }),
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    return discover(join(root, 'blueprint.yaml')).find((file) => file.relativePath.endsWith('permits-fees.yaml'));
  }

  test("makes its contracts that type, so the framework treats them as it does any", () => {
    assert.equal(registrySet('extends', true).type, 'registry');
  });

  test('one that extends none of them leaves its contracts custom', () => {
    assert.equal(registrySet('alone', false).type, 'custom');
  });

  test('in a build too, where the build has written its $ref as a path to the file', () => {
    const root = join(dir, 'built');
    const files = {
      '.blueprint/manifest.yaml': yaml.dump({ packages: [
        { name: '@codeforamerica/blueprint-core', url: 'https://contracts.codeforamerica.org/core/', folder: 'packages/@codeforamerica/blueprint-core' },
        { name: 'permits', url: 'https://example.org/permits/', folder: 'packages/permits' },
      ] }),
      'packages/@codeforamerica/blueprint-core/schemas/registry-schema.yaml': yaml.dump({ $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' }),
      'packages/permits/schemas/fee-schedule-schema.yaml': yaml.dump({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        allOf: [{ $ref: '../../@codeforamerica/blueprint-core/schemas/registry-schema.yaml' }],
      }),
      'packages/permits/domains/permits/permits-fees.yaml': yaml.dump({
        $schema: 'https://example.org/permits/schemas/fee-schedule-schema.yaml', domain: 'permits', type: 'fee-schedule', entries: {},
      }),
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    assert.equal(discover(root).find((file) => file.relativePath.endsWith('permits-fees.yaml')).type, 'registry');
  });

  test('in a set given as a folder too, whose files have no URL but the $id a schema declares', () => {
    const root = join(dir, 'folder');
    const files = {
      'schemas/fee-schedule-schema.yaml': yaml.dump({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://example.org/permits/schemas/fee-schedule-schema.yaml',
        allOf: [{ $ref: 'https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml' }],
      }),
      'domains/permits/permits-fees.yaml': yaml.dump({
        $schema: 'https://example.org/permits/schemas/fee-schedule-schema.yaml', domain: 'permits', type: 'fee-schedule', entries: {},
      }),
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    assert.equal(discover(root).find((file) => file.relativePath.endsWith('permits-fees.yaml')).type, 'registry');
  });

  test('load keeps the type discover found', () => {
    assert.equal(load(registrySet('loaded', true)).type, 'registry');
  });

  test("extending another of the framework's schemas is refused, and its contracts stay custom", () => {
    const root = join(dir, 'machines');
    const files = {
      'package.json': JSON.stringify({ name: 'permits', version: '1.0.0' }),
      'blueprint.yaml': yaml.dump({ sources: ['contracts'], url: 'https://example.org/permits/' }),
      'contracts/schemas/permit-machine-schema.yaml': yaml.dump({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        allOf: [{ $ref: 'https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml' }],
      }),
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    const docs = discover(join(root, 'blueprint.yaml')).map(load);
    const messages = validate(docs).results
      .filter((r) => r.path.endsWith('permit-machine-schema.yaml'))
      .flatMap((r) => r.errors.filter((e) => e.rule === 'extends-unsupported').map((e) => e.message));
    assert.deepEqual(messages, [
      "This schema extends the framework's state-machine schema. A package can extend only a registry's or a config's schema, " +
        'whose entries the framework leaves open; for another kind of contract, write a schema of its own, which makes its contracts custom.',
    ]);
  });
});

