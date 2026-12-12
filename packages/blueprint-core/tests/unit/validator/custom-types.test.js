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
