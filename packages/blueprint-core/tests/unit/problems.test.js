/**
 * extract(docs, 'problems'): each error code the contracts define, with its
 * Problem Details type, title and meaning, and the statuses responses carry it with.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load, extract } from '../../src/index.js';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';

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
