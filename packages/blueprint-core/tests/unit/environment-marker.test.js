/**
 * `x-environments` is no longer read: what differs by environment goes in
 * that environment's overlay. A marker left in a contract is warned about.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { validate } from '../../src/validate.js';

const api = (paths) => toDoc({
  path: '/set/domains/demo/demo-openapi.yaml',
  relativePath: 'domains/demo/demo-openapi.yaml',
  type: 'openapi',
  content: { openapi: '3.1.0', info: { title: 'Demo', version: '1', 'x-domain': 'demo' }, paths },
});

const markerWarnings = (doc) => validate([doc]).results.flatMap((r) => r.warnings).filter((w) => w.rule === 'x-environments-ignored');

test('a node marked x-environments is warned about, where it is', () => {
  const found = markerWarnings(api({ '/health': { 'x-environments': ['development'], get: { responses: { 200: { description: 'OK' } } } } }));
  assert.equal(found.length, 1);
  assert.match(found[0].path, /#\/paths\/\/health$/);
  assert.match(found[0].message, /--env-overlay/);
});

test('a contract with no marker has no warning', () => {
  assert.deepEqual(markerWarnings(api({})), []);
});
