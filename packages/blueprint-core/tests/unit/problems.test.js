/**
 * extract(docs, 'problems'): each error code the contracts define, with its
 * Problem Details type, title and meaning, and the statuses responses carry it with.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import yaml from 'js-yaml';
import { discover, load, extract } from '../../src/index.js';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { validateSchemas } from '../../src/validator/json-schema-validator.js';

const problems = extract(discover(buildDir).map(load), 'problems');

test('a problem has its type under its package\'s URL, its title and what it means', () => {
  assert.deepEqual(problems.NOT_FOUND, {
    code: 'NOT_FOUND',
    type: 'https://contracts.codeforamerica.org/core/problems/not-found',
    title: 'Not found',
    description: "The record or address doesn't exist.",
    statuses: [404],
  });
});

test('a problem\'s statuses are the ones the set\'s responses carry it with', () => {
  assert.deepEqual(problems.CONFLICT.statuses, [409], 'shared and generated responses alike');
  assert.deepEqual(problems.UNSUPPORTED_MEDIA_TYPE.statuses, [415]);
  assert.deepEqual(problems.GONE.statuses, [410], 'an inline response too');
});

test('every code the error schema lists is a problem', () => {
  assert.equal(Object.keys(problems).length, 19);
  assert.ok(Object.values(problems).every((problem) => problem.title && problem.description && problem.type.endsWith(problem.code.toLowerCase().replace(/_/g, '-'))));
});

test('a problem has to have a title, as its registry\'s schema says (problems-schema.yaml)', () => {
  const file = (entry) => ({
    relativePath: 'domains/platform/platform-registry-problems.yaml',
    spec: { $schema: 'https://contracts.codeforamerica.org/core/schemas/problems-schema.yaml', domain: 'platform', type: 'problems', entries: { NOT_FOUND: entry } },
  });
  // Core's schemas, as validate gives them (validate.js, shippedSchemas).
  const dir = new URL('../../base-contracts/schemas/', import.meta.url);
  const schemas = readdirSync(dir).filter((name) => name.endsWith('.yaml')).map((name) => yaml.load(readFileSync(new URL(name, dir), 'utf8')));
  const resultOf = (entry) => validateSchemas([file(entry)], { schemas }).results.find((r) => r.relativePath.endsWith('problems.yaml'));
  assert.equal(resultOf({ title: 'Not found', description: "The record doesn't exist." }).valid, true, 'with a title');
  const refused = resultOf({ description: "The record doesn't exist." });
  assert.equal(refused.uncheckable, undefined, 'it was checked');
  assert.equal(refused.valid, false, 'without one');
});
