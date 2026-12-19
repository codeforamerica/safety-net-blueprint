/**
 * Polymorphic references name their type field, which is an enum whose values
 * each name a resource: in snake_case in the reference's own domain, through
 * the mapping as { resource, domain }, or External.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { polymorphicReferenceErrors } from '../../../src/validator/polymorphic-validator.js';

const returns = (name) => ({ get: { responses: { 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } } } });

const set = (link, others = []) => [toDoc({
  path: '/set/domains/docs/docs-openapi.yaml',
  relativePath: 'domains/docs/docs-openapi.yaml',
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: 'Docs', version: '1.0.0', 'x-domain': 'docs' },
    paths: {
      '/applications/{applicationId}': returns('Application'),
      '/cases/{caseId}': returns('Case'),
      '/links/{linkId}': returns('DocumentLink'),
    },
    components: { schemas: { Application: { type: 'object' }, Case: { type: 'object' }, DocumentLink: link } },
  },
}), ...others];

// Another domain with a resource of its own.
const intake = toDoc({
  path: '/set/domains/intake/intake-openapi.yaml',
  relativePath: 'domains/intake/intake-openapi.yaml',
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
    paths: { '/interviews/{interviewId}': returns('Interview') },
    components: { schemas: { Interview: { type: 'object' } } },
  },
});

const link = ({ type = { type: 'string', enum: ['application', 'case'] }, relationship = {} } = {}) => ({
  type: 'object',
  properties: {
    subjectType: type,
    subjectId: {
      type: 'string', format: 'uuid',
      'x-relationship': { resource: 'Polymorphic', discriminator: { propertyName: 'subjectType' }, ...relationship },
    },
  },
});

const rules = (docs) => polymorphicReferenceErrors({ docs }).map((e) => e.rule);

test('values that name resources in snake_case pass', () => {
  assert.deepEqual(rules(set(link())), []);
});

test('a reference must name its type field', () => {
  const missing = link({ relationship: { discriminator: undefined } });
  assert.deepEqual(rules(set(missing)), ['polymorphic-type-field']);
  const wrong = link({ relationship: { discriminator: { propertyName: 'kind' } } });
  assert.deepEqual(rules(set(wrong)), ['polymorphic-type-field']);
});

const severities = (docs) => polymorphicReferenceErrors({ docs }).map((e) => `${e.rule}:${e.severity ?? 'error'}`);

test('a type field nothing gave values is a warning when no request has to name it', () => {
  // A package leaves it open, as decision support does; here no request writes a link.
  assert.deepEqual(severities(set(link({ type: { type: 'string' } }))), ['polymorphic-type-no-values:warning']);
});

test('a type field nothing gave values is an error when every request that writes the record names it', () => {
  const required = { ...link({ type: { type: 'string', not: {} } }), required: ['subjectType', 'subjectId'] };
  const [doc] = set(required);
  const posted = toDoc({
    ...doc,
    content: {
      ...doc.content,
      paths: {
        ...doc.content.paths,
        '/links': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/DocumentLink' } } } } } },
      },
    },
  });
  const findings = polymorphicReferenceErrors({ docs: [posted] });
  assert.deepEqual(findings.map((f) => `${f.rule}:${f.severity ?? 'error'}`), ['polymorphic-type-no-values:error']);
  assert.match(findings[0].message, /appending to subjectType's enum with an overlay/);
});

test('one in something optional the request may leave out, such as a list of evidence, is a warning', () => {
  const evidence = { type: 'object', required: ['subjectType', 'subjectId'], ...link({ type: { type: 'string' } }) };
  const [doc] = set({ type: 'object', properties: { evidence: { type: 'array', items: evidence } } });
  const posted = toDoc({
    ...doc,
    content: { ...doc.content, paths: { '/links': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/DocumentLink' } } } } } } } },
  });
  assert.deepEqual(severities([posted]), ['polymorphic-type-no-values:warning']);
});

test('a value that names no resource fails, unless mapped to one or to External', () => {
  const typo = link({ type: { type: 'string', enum: ['application', 'cse'] } });
  assert.deepEqual(rules(set(typo)), ['polymorphic-type-names-nothing']);
  const mapped = link({
    type: { type: 'string', enum: ['application', 'matter', 'chat'] },
    relationship: { discriminator: { propertyName: 'subjectType', mapping: { matter: { resource: 'Case' }, chat: 'External' } } },
  });
  assert.deepEqual(rules(set(mapped)), []);
});

test('a value names a resource in the reference\'s own domain, unless its mapping names another', () => {
  const interview = link({ type: { type: 'string', enum: ['application', 'interview'] } });
  assert.deepEqual(rules(set(interview, [intake])), ['polymorphic-type-names-nothing']);
  const mapped = link({
    type: { type: 'string', enum: ['application', 'interview'] },
    relationship: { discriminator: { propertyName: 'subjectType', mapping: { interview: { resource: 'Interview', domain: 'intake' } } } },
  });
  assert.deepEqual(rules(set(mapped, [intake])), []);
});

test('a mapping is a resource or External', () => {
  const named = link({ relationship: { discriminator: { propertyName: 'subjectType', mapping: { case: 'Case' } } } });
  assert.deepEqual(rules(set(named)), ['polymorphic-mapping']);
});

test('null, for a record naming nothing, is not a type', () => {
  assert.deepEqual(rules(set(link({ type: { type: ['string', 'null'], enum: ['application', null] } }))), []);
});
