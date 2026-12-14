/**
 * Every operation a set has, and finding one by what names it.
 *
 * An operationId is unique in the set (duplicate-operation-id), so an id finds
 * one operation. Two documents declaring it, which validation reports, find
 * nothing, and say which.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { extract } from '../../src/index.js';
import { findOperation } from '../../src/operations.js';
import { validateCrossArtifact } from '../../src/validator/state-machine-validator.js';
import { schemaIndexOf } from '../../src/indexes.js';

const ok = { 200: { description: 'OK' } };
const api = (domain, paths, name = domain) => toDoc({
  path: `/set/domains/${domain}/${name}-openapi.yaml`,
  relativePath: `domains/${domain}/${name}-openapi.yaml`,
  type: 'openapi',
  content: { openapi: '3.1.0', info: { title: name, version: '1', 'x-domain': domain }, servers: [{ url: `/${domain}` }], paths },
});

const intake = api('intake', {
  '/applications': { get: { operationId: 'listApplications', responses: ok } },
  '/applications/{applicationId}': { parameters: [{ name: 'applicationId', in: 'path', required: true, schema: { type: 'string' } }], patch: { operationId: 'updateApplication', responses: ok } },
  '/search': { get: { operationId: 'search', responses: ok } },
});
const workflow = api('workflow', {
  '/tasks': { get: { operationId: 'listTasks', responses: ok } },
  '/search': { get: { operationId: 'search', responses: ok } },
});
const events = toDoc({
  path: '/set/domains/workflow/workflow-events-asyncapi.yaml',
  relativePath: 'domains/workflow/workflow-events-asyncapi.yaml',
  type: 'asyncapi',
  content: {
    asyncapi: '3.0.0', info: { title: 'e', version: '1', 'x-domain': 'workflow' },
    channels: { 'intake.application.submitted': { $ref: '../intake/intake-events-asyncapi.yaml#/channels/intake.application.submitted' } },
    operations: { workflowReceivesIntakeApplicationSubmitted: { action: 'receive', channel: { $ref: '#/channels/intake.application.submitted' } } },
  },
});

describe('extract(docs, \'operations\')', () => {
  const operations = extract([intake, workflow, events], 'operations');

  test('has each OpenAPI and AsyncAPI operation, under the domain whose API it is in', () => {
    assert.deepEqual(findOperation(operations, 'listTasks').operation,
      { id: 'listTasks', domain: 'workflow', api: null, file: 'domains/workflow/workflow-openapi.yaml', kind: 'openapi', method: 'GET', path: '/tasks' });
    assert.deepEqual(findOperation(operations, 'workflowReceivesIntakeApplicationSubmitted').operation,
      { id: 'workflowReceivesIntakeApplicationSubmitted', domain: 'workflow', api: null, file: 'domains/workflow/workflow-events-asyncapi.yaml', kind: 'asyncapi', action: 'receive', event: 'intake.application.submitted' });
  });

  test('an id two documents declare finds nothing, and lists both', () => {
    const found = findOperation(operations, 'search');
    assert.equal(found.operation, undefined);
    assert.deepEqual(found.candidates.map((o) => o.file), ['domains/intake/intake-openapi.yaml', 'domains/workflow/workflow-openapi.yaml']);
  });

  test('an events document\'s operations are in its domain\'s API', () => {
    assert.equal(findOperation(operations, 'workflowReceivesIntakeApplicationSubmitted').operation.domain, 'workflow');
  });

  test('a document named looks only there, and in the rest of its domain\'s API', () => {
    assert.equal(findOperation(operations, 'search', { file: 'domains/intake/intake-openapi.yaml' }).operation.domain, 'intake');
    assert.equal(findOperation(operations, 'workflowReceivesIntakeApplicationSubmitted', { file: 'domains/workflow/workflow-openapi.yaml' }).operation.kind, 'asyncapi');
  });

  test('is plain data: byId gives every operation each id names', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(operations)), operations);
    assert.deepEqual(operations.byId.search.map((o) => o.file), ['domains/intake/intake-openapi.yaml', 'domains/workflow/workflow-openapi.yaml']);
  });

  test('nothing has an id no document declares', () => {
    assert.deepEqual(findOperation(operations, 'nope').candidates, []);
  });

  test('includes what the build will generate, on a set not yet built', () => {
    const machine = toDoc({
      path: '/set/domains/workflow/workflow-state-machine.yaml',
      relativePath: 'domains/workflow/workflow-state-machine.yaml',
      type: 'state-machine',
      content: {
        domain: 'workflow',
        machines: [{
          object: 'Task', states: [{ id: 'open' }], initialState: 'open',
          on: [{ type: 'intake.application.updated', steps: [] }],
        }],
      },
    });
    const returns = (name) => ({ 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } });
    const tasks = api('workflow', {
      '/tasks': { get: { operationId: 'listTasks', responses: returns('TaskList') }, post: { operationId: 'createTask', responses: returns('Task') } },
      '/tasks/{taskId}': { parameters: [{ name: 'taskId', in: 'path', required: true, schema: { type: 'string' } }], get: { operationId: 'getTask', responses: returns('Task') } },
    });
    tasks.content.components = { schemas: { Task: { type: 'object' }, TaskList: { type: 'object' } } };
    const generated = extract([intake, tasks, machine], 'operations');
    assert.equal(findOperation(generated, 'sendWorkflowTaskCreated').operation?.kind, 'asyncapi');
  });

  test('an id on two operations in one document is reported', () => {
    const twice = api('intake', {
      '/a': { get: { operationId: 'getThing', responses: ok } },
      '/b': { get: { operationId: 'getThing', responses: ok } },
    });
    assert.deepEqual(extract([twice], 'operations').repeated.map((o) => o.path), ['/b']);
  });
});

describe('a state machine\'s call to an operation', () => {
  const operations = extract([intake, workflow, events], 'operations');
  const machine = (operationId) => ({
    domain: 'workflow',
    // No object, so nothing but the call is checked against the set.
    machines: [{ states: [{ id: 'open' }], initialState: 'open', actions: [{ id: 'go', steps: [{ call: { operationId } }] }] }],
  });
  const rules = (operationId) => validateCrossArtifact('m.yaml', machine(operationId), schemaIndexOf([]), new Map(), {}, operations)
    .filter((e) => e.rule.endsWith('-operation'));

  test('naming an id one API has is fine', () => {
    assert.deepEqual(rules('listTasks'), []);
  });

  test('naming an id two documents declare is an error naming both', () => {
    const [error] = rules('search');
    assert.equal(error.rule, 'ambiguous-operation');
    assert.equal(error.message, 'call: "search" names more than one operation (domains/intake/intake-openapi.yaml, domains/workflow/workflow-openapi.yaml); give each its own operationId.');
  });

  test('naming an id nothing has is an error', () => {
    assert.deepEqual(rules('nope').map((e) => e.rule), ['unknown-operation']);
  });
});

describe('two OpenAPI documents declaring one route', () => {
  test('is a duplicate-route error on each, naming both', async () => {
    const { validate } = await import('../../src/validate.js');
    const adapter = (name) => toDoc({
      path: `/set/domains/eligibility/${name}-openapi.yaml`,
      relativePath: `domains/eligibility/${name}-openapi.yaml`,
      type: 'openapi',
      content: {
        openapi: '3.1.0', info: { title: name, version: '1', 'x-domain': 'eligibility' },
        servers: [{ url: 'http://localhost:9090' }],
        paths: { '/evaluate/determination': { post: { operationId: `evaluate${name.length}`, responses: ok } } },
      },
    });
    const errors = validate([adapter('eligibility-adapter'), adapter('other-adapter')]).results
      .flatMap((r) => r.errors).filter((e) => e.rule === 'duplicate-route');
    assert.equal(errors.length, 2);
    assert.match(errors[0].message, /POST \/evaluate\/determination is claimed by domains\/eligibility\/eligibility-adapter-openapi\.yaml and domains\/eligibility\/other-adapter-openapi\.yaml/);
  });
});

describe('a state machine call by path', () => {
  const machine = (call) => toDoc({
    path: '/set/domains/intake/intake-state-machine.yaml',
    relativePath: 'domains/intake/intake-state-machine.yaml',
    type: 'state-machine',
    content: { domain: 'intake', machines: [{ object: 'Application', states: [{ id: 'draft' }], initialState: 'draft', actions: [{ id: 'go', steps: [{ call }] }] }] },
  });
  const warned = async (call) => {
    const { validate } = await import('../../src/validate.js');
    return validate([machine(call)]).results.flatMap((r) => r.warnings).filter((w) => w.rule === 'call-by-path-across-domains');
  };

  test('into its own domain is the machine\'s own write, and not warned about', async () => {
    assert.deepEqual(await warned({ PATCH: 'intake/applications/$object.id' }), []);
  });

  test('into another domain is warned about, naming the operationId form', async () => {
    const [warning] = await warned({ POST: 'eligibility/determinations' });
    assert.match(warning.message, /call by path into eligibility, so it skips that API and routing\. Call the operation by its operationId/);
  });

  test('by operationId is not', async () => {
    assert.deepEqual(await warned({ operationId: 'createDetermination' }), []);
  });
});
