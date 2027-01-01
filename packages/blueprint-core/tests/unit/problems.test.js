/**
 * The platform's problems registry: each error code the contracts define,
 * with its Problem Details type, title and meaning, as RFC 9457's own
 * registry of problem types gives each one, and read as any registry is.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import yaml from 'js-yaml';
import { discover, load, extract } from '../../src/index.js';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { validateSchemas } from '../../src/validator/json-schema-validator.js';

const problems = extract(discover(buildDir).map(load), 'registries').platform.problems;

test('a problem has its type, its title and what it means', () => {
  assert.deepEqual(problems.NOT_FOUND, {
    type: 'https://contracts.codeforamerica.org/core/problems/not-found',
    title: 'Not found',
    description: "The record or address doesn't exist.",
  });
});

test('every problem has a type, a title and what it means', () => {
  assert.equal(Object.keys(problems).length, 19);
  for (const [code, problem] of Object.entries(problems)) {
    assert.ok(URL.canParse(problem.type) && problem.title && problem.description, code);
  }
});

test('a problem has to have a type and a title, as its registry\'s schema says (problems-schema.yaml)', () => {
  const file = (entry) => ({
    relativePath: 'domains/platform/platform-registry-problems.yaml',
    spec: { $schema: 'https://contracts.codeforamerica.org/core/schemas/problems-schema.yaml', domain: 'platform', type: 'problems', entries: { NOT_FOUND: entry } },
  });
  // Core's schemas, as validate gives them (validate.js, shippedSchemas).
  const dir = new URL('../../base-contracts/schemas/', import.meta.url);
  const schemas = readdirSync(dir).filter((name) => name.endsWith('.yaml')).map((name) => yaml.load(readFileSync(new URL(name, dir), 'utf8')));
  const resultOf = (entry) => validateSchemas([file(entry)], { schemas }).results.find((r) => r.relativePath.endsWith('problems.yaml'));
  const type = 'https://contracts.codeforamerica.org/core/problems/not-found';
  const description = "The record doesn't exist.";
  assert.equal(resultOf({ type, title: 'Not found', description }).valid, true, 'with both');
  for (const [missing, entry] of [['type', { title: 'Not found', description }], ['title', { type, description }]]) {
    const refused = resultOf(entry);
    assert.equal(refused.uncheckable, undefined, `without a ${missing}, it was checked`);
    assert.equal(refused.valid, false, `and refused without a ${missing}`);
  }
});
