/**
 * Two documents of one context serving a resource of the same name are a
 * validation error on each, naming both: a state machine finds its resource,
 * and the build names its events, by the context and the name.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { duplicateResources } from '../../src/validator/resource-validator.js';
import { validate } from '../../src/validate.js';
import { build } from '../../src/build.js';

const ok = (schema) => ({ responses: { 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } } } });

/** An API in a context, serving one resource at the collection given. */
const api = (domain, file, collection, schema, extra = {}) => toDoc({
  path: `/s/${file}`,
  relativePath: file,
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: file, version: '1.0.0', 'x-domain': domain },
    paths: {
      [collection]: { get: ok(`${schema}List`) },
      [`${collection}/{id}`]: { get: ok(schema) },
    },
    components: { schemas: { [schema]: { type: 'object' }, [`${schema}List`]: { type: 'object' } } },
    ...extra,
  },
});

const messages = (errors) => errors.map((e) => e.message);
const pathsOf = (findings) => [...new Set(findings.map((e) => e.path))];

describe('duplicate resources', () => {
  test('two documents of one context serving one name are an error on each, naming both', () => {
    const screening = api('intake', 'domains/intake/screening-openapi.yaml', '/screening-applications', 'Application');
    const applying = api('intake', 'packages/@x/applying/domains/intake/applying-openapi.yaml', '/applying-applications', 'Application');
    const errors = duplicateResources({ docs: [screening, applying] });
    assert.deepEqual(pathsOf(errors), [screening.path, applying.path]);
    assert.match(messages(errors)[0], /^intake has two Application resources: domains\/intake\/screening-openapi\.yaml and packages\/@x\/applying\/domains\/intake\/applying-openapi\.yaml\./);
    assert.equal(errors.find((e) => e.path === screening.path).rule, 'duplicate-resource');
  });

  test('the same name in two contexts is no conflict', () => {
    const errors = duplicateResources({ docs: [
      api('intake', 'domains/intake/intake-openapi.yaml', '/applications', 'Application'),
      api('eligibility', 'domains/eligibility/eligibility-openapi.yaml', '/applications', 'Application'),
    ] });
    assert.equal(errors.length, 0);
  });

  test('an adapter, answered outside the contracts, and a deprecated document are left out', () => {
    const intake = api('intake', 'domains/intake/intake-openapi.yaml', '/applications', 'Application');
    const adapter = api('intake', 'domains/intake/intake-adapter-openapi.yaml', '/check', 'Application', { 'x-relationship': { type: 'external' } });
    const old = api('intake', 'domains/intake/intake-v1-openapi.yaml', '/old-applications', 'Application', { info: { title: 'old', version: '1', 'x-domain': 'intake', 'x-status': 'deprecated' } });
    assert.equal(duplicateResources({ docs: [intake, adapter, old] }).length, 0);
  });

  test('validate reports it, and not the events the two generate as written by hand', () => {
    // Each creates its record, so the build generates intake.application.created for both.
    const creating = (file, collection) => {
      const doc = api('intake', file, collection, 'Application');
      doc.content.paths[collection].post = { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } }, ...ok('Application') };
      return doc;
    };
    const built = build([
      creating('domains/intake/screening-openapi.yaml', '/screening-applications'),
      creating('domains/intake/applying-openapi.yaml', '/applying-applications'),
    ]).docs;
    assert.equal(built.filter((d) => /events-asyncapi/.test(d.relativePath)).length, 1, 'one events document, for the domain\'s own API');
    const { results } = validate(built);
    const rules = results.flatMap((r) => r.errors.map((e) => e.rule));
    assert.equal(rules.filter((rule) => rule === 'duplicate-resource').length, 2);
    assert.equal(rules.includes('channel-generated'), false);
  });
});
