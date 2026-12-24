/**
 * How contexts relate, in Domain-Driven Design's terms, worked out from the
 * contracts: a shared kernel is definitions no context owns that two contexts
 * use, by $ref or by citing its registries; citing a context's registry is
 * depending on that context.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '@codeforamerica/blueprint-core';
import { sharedKernels, referenceFlows, relationshipsOf } from '../../../src/context-map/relationships.js';

const api = (domain, pkg, extra = {}) => load({
  relativePath: `packages/${pkg}/${domain}-openapi.yaml`, package: pkg, type: 'openapi',
  content: { openapi: '3.1.0', info: { title: domain, version: '1', 'x-domain': domain }, paths: {}, ...extra },
});
const registry = load({
  relativePath: 'packages/shared/platform-registry-policies.yaml', package: 'shared', type: 'registry',
  content: { domain: 'platform', type: 'policies', entries: { a: { description: 'A' } } },
});
const schema = load({ relativePath: 'packages/shared/schemas/address.yaml', package: 'shared', type: 'schema', content: { Address: { type: 'object' } } });
const annotations = (domain, pkg) => load({
  relativePath: `packages/${pkg}/${domain}-annotations.yaml`, package: pkg, type: 'annotations',
  content: { domain, registryDomains: { platform: ['policies'] }, schema: {} },
});

describe('shared kernels', () => {
  it('pairs the contexts that cite one package\'s registries, or $ref its files', () => {
    const intake = api('intake', 'intake', { components: { schemas: { Home: { $ref: '../shared/schemas/address.yaml#/Address' } } } });
    const docs = [intake, annotations('eligibility', 'eligibility'), api('eligibility', 'eligibility'), registry, schema];
    assert.deepEqual(sharedKernels(docs), [{ contexts: ['eligibility', 'intake'], package: 'shared' }]);
  });

  it("isn't a registry that names a context: citing it is depending on that context", () => {
    const docs = [annotations('intake', 'intake'), api('intake', 'intake'), annotations('eligibility', 'eligibility'), api('eligibility', 'eligibility'), api('platform', 'core'), registry];
    assert.deepEqual(sharedKernels(docs), []);
    assert.deepEqual(referenceFlows(docs).map(({ from, to, name }) => `${from} ${to} ${name}`).sort(), ['eligibility platform policies registry', 'intake platform policies registry']);
  });

  it('isn\'t a package with an API of its own, as the framework is', () => {
    const withApi = load({ ...api('platform', 'shared'), relativePath: 'packages/shared/platform-openapi.yaml' });
    const docs = [annotations('intake', 'intake'), api('intake', 'intake'), annotations('eligibility', 'eligibility'), api('eligibility', 'eligibility'), registry, withApi];
    assert.deepEqual(sharedKernels(docs), []);
  });
});

describe('references between contexts', () => {
  it("are another context's records a field names, by foreign key or a polymorphic mapping, and schemas from its package", () => {
    const eligibility = api('eligibility', 'eligibility', { components: { schemas: {
      Determination: { properties: { applicationId: { type: 'string', 'x-relationship': { domain: 'intake', resource: 'Application' } } } },
      Note: { properties: { subjectId: { type: 'string', 'x-relationship': { resource: 'Polymorphic', discriminator: { propertyName: 'subjectType', mapping: { interview: { resource: 'Interview', domain: 'intake' }, chat: 'External' } } } } } },
      Proof: { $ref: '../documents/documents-openapi.yaml#/components/schemas/Document' },
    } } });
    const documents = load({ relativePath: 'packages/documents/documents-openapi.yaml', package: 'documents', type: 'openapi', content: { openapi: '3.1.0', info: { title: 'Documents', version: '1', 'x-domain': 'documents' }, paths: {} } });
    const flows = referenceFlows([eligibility, api('intake', 'intake'), documents]).map(({ from, to, name }) => `${from} ${to} ${name}`).sort();
    assert.deepEqual(flows, ['eligibility documents Document', 'eligibility intake Application', 'eligibility intake Interview']);
  });
});

describe("a context's relationships", () => {
  const mapConfig = {
    domains: [{ id: 'intake' }, { id: 'eligibility' }, { id: 'decision_support' }],
    events: [{ name: 'intake.application.submitted', publisher: 'intake', subscribers: ['eligibility'] }],
    apis: [{ call: 'createSuggestion', domain: 'decision_support', callers: ['intake'] }],
    kernels: [{ contexts: ['eligibility', 'intake'], package: 'shared' }],
  };

  it('says what passes each way with each partner, and the kernels they share', () => {
    assert.deepEqual(Object.fromEntries(relationshipsOf(mapConfig, 'intake')), {
      decision_support: { out: [{ name: 'createSuggestion', type: 'api' }], in: [], kernels: [] },
      eligibility: { out: [{ name: 'intake.application.submitted', type: 'event' }], in: [], kernels: ['shared'] },
    });
    assert.deepEqual(relationshipsOf(mapConfig, 'eligibility').get('intake').kernels, ['shared']);
  });
});
