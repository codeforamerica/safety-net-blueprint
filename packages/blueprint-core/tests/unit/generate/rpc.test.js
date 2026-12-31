/**
 * Unit tests for the RPC overlay generator
 * Tests overlay generation from state machine contracts
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import yaml from 'js-yaml';
import {
  generateOverlay,
  buildOperationId,
  rewriteLocalDefsRefs,
  hoistDefs
} from '../../../src/generate/rpc.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function createTempDir() {
  const tmpDir = join(__dirname, `tmp-rpc-overlay-${Date.now()}`);
  mkdirSync(tmpDir, { recursive: true });
  return tmpDir;
}

function removeTempDir(dir) {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore
  }
}

// Sample state machine for testing
const sampleStateMachine = {
  domain: 'workflow',
  object: 'Task',
  apiSpec: 'workflow-openapi.yaml',
  machines: [
    {
      object: 'Task',
      states: [
        { id: 'pending' },
        { id: 'in_progress' },
        { id: 'completed' }
      ],
      initialState: 'pending',
      actions: [
        {
          id: 'claim',
          transition: { from: 'pending', to: 'in_progress' },
          steps: [{ set: { field: 'assignedToId', value: '$caller.id' } }]
        },
        {
          id: 'complete',
          transition: { from: 'in_progress', to: 'completed' },
          schema: {
            request: {
              type: 'object',
              properties: {
                outcome: { type: 'string', description: 'Completion outcome' }
              },
              required: ['outcome']
            }
          }
        },
        {
          id: 'release',
          transition: { from: 'in_progress', to: 'pending' },
          schema: {
            request: {
              type: 'object',
              properties: {
                reason: { type: 'string', description: 'Why the task is being released' }
              },
              required: ['reason']
            }
          }
        }
      ]
    }
  ]
};

const sampleEndpointInfo = {
  itemPath: '/tasks/{taskId}',
  schemaRef: '#/components/schemas/Task',
  relativePath: 'workflow-openapi.yaml',
  spec: {
    components: {
      parameters: {
        TaskIdParam: { name: 'taskId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
      }
    }
  }
};

// =============================================================================
// buildOperationId
// =============================================================================

test('buildOperationId — creates correct operation ID', () => {
  assert.strictEqual(buildOperationId('claim', 'Task'), 'claimTask');
  assert.strictEqual(buildOperationId('complete', 'Task'), 'completeTask');
  assert.strictEqual(buildOperationId('release', 'Task'), 'releaseTask');
  assert.strictEqual(buildOperationId('process-suggestions', 'Interview'), 'processSuggestionsInterview');
});

// =============================================================================
// generateOverlay
// =============================================================================

test('generateOverlay — creates valid overlay structure', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);

  assert.strictEqual(overlay.overlay, '1.0.0');
  assert.ok(overlay.info.title.includes('workflow'));
  assert.ok(overlay.info.description.includes('workflow-state-machine.yaml'));
  assert.strictEqual(overlay.actions.length, 1);
  assert.strictEqual(overlay.actions[0].target, '$.paths');
});

test('generateOverlay — creates one path per transition', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const paths = overlay.actions[0].update;

  assert.ok(paths['/tasks/{taskId}/claim']);
  assert.ok(paths['/tasks/{taskId}/complete']);
  assert.ok(paths['/tasks/{taskId}/release']);
  assert.strictEqual(Object.keys(paths).length, 3);
});

test('generateOverlay — each path has POST operation', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const paths = overlay.actions[0].update;

  for (const pathItem of Object.values(paths)) {
    assert.ok(pathItem.post, 'Each path should have a post operation');
    assert.ok(pathItem.post.operationId);
    assert.ok(pathItem.post.responses);
    assert.ok(pathItem.post.responses['200']);
    assert.ok(pathItem.post.responses['409']);
  }
});

test('generateOverlay — includes parameter refs', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const pathItem = overlay.actions[0].update['/tasks/{taskId}/claim'];

  assert.strictEqual(pathItem.parameters.length, 1);
  assert.strictEqual(pathItem.parameters[0].$ref, '#/components/parameters/TaskIdParam');
});

test('generateOverlay — includes tags from API spec', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const claimOp = overlay.actions[0].update['/tasks/{taskId}/claim'].post;

  assert.deepStrictEqual(claimOp.tags, ['Tasks']);
});

test('generateOverlay — includes requestBody for actions with body', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const paths = overlay.actions[0].update;

  // claim has empty requestBodies entry — no requestBody
  assert.strictEqual(paths['/tasks/{taskId}/claim'].post.requestBody, undefined);

  // complete has a requestBody
  const completeBody = paths['/tasks/{taskId}/complete'].post.requestBody;
  assert.ok(completeBody);
  assert.strictEqual(completeBody.required, true);
  assert.ok(completeBody.content['application/json'].schema.properties.outcome);

  // release has a requestBody
  const releaseBody = paths['/tasks/{taskId}/release'].post.requestBody;
  assert.ok(releaseBody);
  assert.strictEqual(releaseBody.required, true);
  assert.ok(releaseBody.content['application/json'].schema.properties.reason);
});

test('generateOverlay — references resource schema in 200 response', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const claimOp = overlay.actions[0].update['/tasks/{taskId}/claim'].post;
  const schema = claimOp.responses['200'].content['application/json'].schema;

  assert.strictEqual(schema.$ref, '#/components/schemas/Task');
});

test('generateOverlay — an action that says what it answers with declares that schema, its $defs hoisted', () => {
  const stateMachine = {
    domain: 'communication',
    machines: [{
      object: 'Transcript', states: [{ id: 'recording' }], initialState: 'recording',
      actions: [{
        id: 'request-credentials',
        transition: { from: 'recording' },
        steps: [{ call: { operationId: 'requestCredentials' }, bind: '$connection' }],
        response: { schema: { $ref: '#/$defs/StreamConnection' }, payload: { url: '$connection.url' } },
      }],
    }],
    $defs: { StreamConnection: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } } },
  };
  const overlay = generateOverlay(stateMachine, { ...sampleEndpointInfo, basePath: '/transcripts', paramName: 'transcriptId', schemaRef: '#/components/schemas/Transcript' });
  const path = Object.keys(overlay.actions[0].update).find((p) => p.endsWith('/request-credentials'));
  const schema = overlay.actions[0].update[path].post.responses['200'].content['application/json'].schema;
  assert.strictEqual(schema.$ref, '#/components/schemas/StreamConnection');
  const hoisted = overlay.actions.find((a) => a.target === '$.components.schemas');
  assert.ok(hoisted?.update?.StreamConnection, 'the schema it names is hoisted into components');
});

test('generateOverlay — correct operationIds', () => {
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  const paths = overlay.actions[0].update;

  assert.strictEqual(paths['/tasks/{taskId}/claim'].post.operationId, 'claimTask');
  assert.strictEqual(paths['/tasks/{taskId}/complete'].post.operationId, 'completeTask');
  assert.strictEqual(paths['/tasks/{taskId}/release'].post.operationId, 'releaseTask');
});

// =============================================================================
// rewriteLocalDefsRefs / hoistDefs (state-machine $defs leak fix)
// =============================================================================

test('rewriteLocalDefsRefs — rewrites local #/$defs/<Name> refs in place', () => {
  const node = {
    foo: { $ref: '#/$defs/Foo' },
    nested: { bar: { $ref: '#/$defs/Bar' } }
  };
  const collected = new Set();
  rewriteLocalDefsRefs(node, collected);
  assert.strictEqual(node.foo.$ref, '#/components/schemas/Foo');
  assert.strictEqual(node.nested.bar.$ref, '#/components/schemas/Bar');
  assert.deepStrictEqual([...collected].sort(), ['Bar', 'Foo']);
});

test('rewriteLocalDefsRefs — leaves cross-file and non-$defs refs alone', () => {
  const node = {
    a: { $ref: './other.yaml#/$defs/X' },
    b: { $ref: '#/components/schemas/Y' },
    c: { $ref: './components/responses.yaml#/BadRequest' }
  };
  const collected = new Set();
  rewriteLocalDefsRefs(node, collected);
  assert.strictEqual(node.a.$ref, './other.yaml#/$defs/X');
  assert.strictEqual(node.b.$ref, '#/components/schemas/Y');
  assert.strictEqual(node.c.$ref, './components/responses.yaml#/BadRequest');
  assert.strictEqual(collected.size, 0);
});

test('hoistDefs — pulls referenced entries from $defs and rewrites their inner refs', () => {
  const defs = {
    Outer: {
      type: 'object',
      properties: { inner: { $ref: '#/$defs/Inner' } },
      required: ['inner']
    },
    Inner: {
      type: 'string',
      enum: ['a', 'b']
    },
    Unused: {
      type: 'object'
    }
  };
  const hoisted = hoistDefs(defs, new Set(['Outer']), 'test-domain');

  // Transitive: Inner pulled in even though only Outer was named
  assert.ok(hoisted.Outer);
  assert.ok(hoisted.Inner);
  // Unreferenced entries are not hoisted
  assert.strictEqual(hoisted.Unused, undefined);
  // Inner ref inside Outer is rewritten to components.schemas form
  assert.strictEqual(hoisted.Outer.properties.inner.$ref, '#/components/schemas/Inner');
  // Source defs unchanged (deep-cloned)
  assert.strictEqual(defs.Outer.properties.inner.$ref, '#/$defs/Inner');
});

test('hoistDefs — missing $defs entry yields a warning and skips, without throwing', () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (msg) => warnings.push(msg);
  try {
    const hoisted = hoistDefs({}, new Set(['DoesNotExist']), 'test-domain');
    assert.deepStrictEqual(hoisted, {});
    assert.strictEqual(warnings.length, 1);
    assert.ok(warnings[0].includes('DoesNotExist'));
    assert.ok(warnings[0].includes('test-domain'));
  } finally {
    console.warn = originalWarn;
  }
});

test('generateOverlay — hoists state-machine $defs into components.schemas and rewrites refs', () => {
  const stateMachine = {
    domain: 'eligibility',
    object: 'Decision',
    apiSpec: 'eligibility-openapi.yaml',
    machines: [
      {
        object: 'Decision',
        states: [{ id: 'pending' }, { id: 'approved' }],
        initialState: 'pending',
        actions: [
          {
            id: 'approve',
            transition: { from: 'pending', to: 'approved' },
            schema: { request: { $ref: '#/$defs/ApproveDecisionRequest' } }
          }
        ]
      }
    ],
    $defs: {
      ApproveDecisionRequest: {
        type: 'object',
        required: ['path'],
        properties: { path: { type: 'string', enum: ['auto', 'manual'] } }
      }
    }
  };
  const endpointInfo = {
    itemPath: '/decisions/{decisionId}',
    paramRefs: [{ $ref: '#/components/parameters/DecisionIdParam' }],
    tag: 'Decisions',
    schemaRef: '#/components/schemas/Decision'
  };

  const overlay = generateOverlay(stateMachine, endpointInfo);

  // Two actions: paths update + components.schemas hoist
  assert.strictEqual(overlay.actions.length, 2);
  assert.strictEqual(overlay.actions[0].target, '$.paths');
  assert.strictEqual(overlay.actions[1].target, '$.components.schemas');

  // requestBody ref in the paths update is rewritten to the components form
  const approveBody = overlay.actions[0].update['/decisions/{decisionId}/approve']
    .post.requestBody.content['application/json'].schema;
  assert.strictEqual(approveBody.$ref, '#/components/schemas/ApproveDecisionRequest');

  // The hoist action carries the matching $defs entry under its original name
  const hoisted = overlay.actions[1].update;
  assert.ok(hoisted.ApproveDecisionRequest);
  assert.strictEqual(hoisted.ApproveDecisionRequest.type, 'object');
  assert.deepStrictEqual(hoisted.ApproveDecisionRequest.required, ['path']);

  // file: scoping carries over so the overlay applies to the right spec
  assert.strictEqual(overlay.extends, 'eligibility-openapi.yaml');
});

test('generateOverlay — no second action when no $defs refs are present', () => {
  // Sample state machine uses inline request schemas (no $defs refs)
  const overlay = generateOverlay(sampleStateMachine, sampleEndpointInfo);
  assert.strictEqual(overlay.actions.length, 1);
  assert.strictEqual(overlay.actions[0].target, '$.paths');
});

test('generateOverlay — does not mutate input state machine schema refs', () => {
  const stateMachine = {
    domain: 'eligibility',
    object: 'Decision',
    apiSpec: 'eligibility-openapi.yaml',
    machines: [
      {
        object: 'Decision',
        states: [{ id: 'pending' }, { id: 'approved' }],
        initialState: 'pending',
        actions: [
          {
            id: 'approve',
            transition: { from: 'pending', to: 'approved' },
            schema: { request: { $ref: '#/$defs/ApproveDecisionRequest' } }
          }
        ]
      }
    ],
    $defs: {
      ApproveDecisionRequest: {
        type: 'object',
        required: ['path'],
        properties: { path: { type: 'string', enum: ['auto', 'manual'] } }
      }
    }
  };
  const endpointInfo = {
    itemPath: '/decisions/{decisionId}',
    paramRefs: [],
    tag: 'Decisions',
    schemaRef: '#/components/schemas/Decision'
  };

  generateOverlay(stateMachine, endpointInfo);

  assert.strictEqual(
    stateMachine.machines[0].actions[0].schema.request.$ref,
    '#/$defs/ApproveDecisionRequest',
    'generateOverlay must not mutate schema.request.$ref on the input state machine'
  );
});

test('generateOverlay — an action lists the errors it can answer with', () => {
  const machine = {
    domain: 'demo', object: 'Widget', apiSpec: 'demo-openapi.yaml',
    $defs: {
      Optional: { type: 'object', properties: { note: { type: 'string' } } },
      Needed: { type: 'object', required: ['reason'], properties: { reason: { type: 'string' } } },
    },
    machines: [{
      object: 'Widget', states: [{ id: 'a' }, { id: 'b' }], initialState: 'a',
      actions: [
        { id: 'plain', transition: { from: 'a', to: 'b' }, steps: [] },
        { id: 'noted', transition: { from: 'a', to: 'b' }, schema: { request: { $ref: '#/$defs/Optional' } }, steps: [] },
        { id: 'reasoned', transition: { from: 'a', to: 'b' }, schema: { request: { $ref: '#/$defs/Needed' } }, steps: [] },
        { id: 'calling', transition: { from: 'a', to: 'b' }, steps: [{ if: 'true', then: [{ call: '$request.call', catch: { to: 'a' } }] }] },
      ],
    }],
  };
  const paths = generateOverlay(machine, { itemPath: '/widgets/{widgetId}', schemaRef: '#/components/schemas/Widget' }).actions[0].update;
  const op = (id) => paths[`/widgets/{widgetId}/${id}`].post;

  assert.deepStrictEqual(Object.keys(op('plain').responses), ['200', '400', '403', '404', '409', '500']);
  assert.match(op('plain').responses['409'].description, /a state this action can't start from, or one of its guards isn't met/);
  assert.deepStrictEqual(op('plain').responses['409'].content['application/json'].schema.allOf[1], { properties: { code: { enum: ['CONFLICT'] } } }, 'carries only CONFLICT');
  assert.ok(op('noted').responses['422'], 'an action that takes a body can refuse it');
  assert.ok(op('calling').responses['422'], 'an action that calls another operation can pass on its 422');
  assert.match(op('calling').description, /When that call fails, the action answers with the call's own status and error/);
  assert.doesNotMatch(op('plain').description, /calls another operation/);

  assert.strictEqual(op('noted').requestBody.required, undefined, 'a body whose schema requires nothing may be left out');
  assert.strictEqual(op('reasoned').requestBody.required, true);
});
