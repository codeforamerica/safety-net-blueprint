/**
 * An annotation cites registry entries by id, with the registry type as the
 * field name. A registry is a domain's list: the one cited is the document's
 * own domain's, unless its `registryDomains` lists the type under another
 * domain.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, validate } from '../../../src/index.js';

function withSet(files, check) {
  const dir = mkdtempSync(join(tmpdir(), 'core-annotation-registries-'));
  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const full = join(dir, relativePath);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, yaml.dump(content));
    }
    check(discover(dir).map(load));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const rules = {
  $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml',
  domain: 'eligibility',
  rulesets: {
    hours: {
      endpoint: { path: '/hours' },
      inputs: { person: { type: 'object', properties: { hoursWorked: { type: 'number' } } } },
      outputs: { meetsHours: {} },
      facts: [{ path: 'meetsHours', expression: 'person.hoursWorked >= 80.0' }],
    },
  },
};
const registry = (domain, type, ids) => ({
  $schema: 'https://blueprint.codeforamerica.org/core/schemas/registry-schema.yaml', version: '1.0', domain, type,
  entries: Object.fromEntries(ids.map((id) => [id, { description: `The ${id} entry.` }])),
});
const annotations = (policies, extra = {}) => ({
  $schema: 'https://blueprint.codeforamerica.org/core/schemas/annotations-schema.yaml', version: '1.0', domain: 'eligibility', ...extra,
  facts: { 'hours.meetsHours': { policies } },
});
const errorsOf = (docs) => validate(docs).results
  .flatMap((result) => result.errors.filter((e) => ['unknown-registry-citation', 'registry-domains'].includes(e.rule)))
  .map((e) => e.message);

const files = (annotation, registries) => ({
  'domains/eligibility/eligibility-rules.yaml': rules,
  'domains/eligibility/eligibility-annotations.yaml': annotation,
  ...registries,
});
const platformPolicies = { 'domains/platform/platform-registry-policies.yaml': registry('platform', 'policies', ['work-requirement']) };

describe('annotation registry citations', () => {
  test('cite another domain\'s registry through registryDomains', () => {
    withSet(files(annotations(['work-requirement'], { registryDomains: { platform: ['policies'] } }), platformPolicies),
      (docs) => assert.deepEqual(errorsOf(docs), []));
  });

  test('an id that isn\'t in that domain\'s registry is reported', () => {
    withSet(files(annotations(['work-requirment'], { registryDomains: { platform: ['policies'] } }), platformPolicies),
      (docs) => assert.deepEqual(errorsOf(docs), ['policies: "work-requirment" is not an entry in platform\'s policies registry.']));
  });

  test('another domain\'s registry cited without registryDomains is reported, naming that domain', () => {
    withSet(files(annotations(['work-requirement']), platformPolicies), (docs) => {
      const [message] = errorsOf(docs);
      assert.match(message ?? '', /eligibility has no policies registry; platform has one\. Cite it with registryDomains: \{ platform: \[policies\] \}/);
    });
  });

  test('the document\'s own domain\'s registry is cited without registryDomains, and another domain\'s of the type is not read', () => {
    withSet(files(annotations(['own-only']), {
      ...platformPolicies,
      'domains/eligibility/eligibility-registry-policies.yaml': registry('eligibility', 'policies', ['own-only']),
    }), (docs) => assert.deepEqual(errorsOf(docs), []));
  });

  test('registryDomains naming a registry its domain doesn\'t have is reported', () => {
    withSet(files(annotations(['work-requirement'], { registryDomains: { intake: ['policies'] } }), platformPolicies),
      (docs) => assert.ok(errorsOf(docs).includes('registryDomains lists "policies" under intake, but intake has no policies registry.')));
  });
});
