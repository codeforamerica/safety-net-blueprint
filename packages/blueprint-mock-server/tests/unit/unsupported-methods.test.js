/**
 * A method the route generator has no handler for is warned about, unless a
 * route registered before already serves it, as a composition's routes serve
 * a state record's PUT: that route answers, so there's nothing to warn of.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { extract } from '@codeforamerica/blueprint-core/browser';
import { apiSpecsFromDocs } from '../../src/spec-loader.js';
import { registerAllRoutes } from '../../src/route-generator.js';
import { addRoute } from '../../src/http/route-table.js';
import { createInstance } from '../../src/instance.js';
import { createMemoryStore } from '../../src/stores/memory-store.js';

const ok = (schema) => ({ 200: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } } } });
const docs = extract({
  artifactVersion: 2, manifest: { packages: [] },
  docs: [{
    path: '/x/domains/things/things-openapi.yaml',
    relativePath: 'domains/things/things-openapi.yaml',
    domain: 'things',
    type: 'openapi',
    provenance: null,
    content: {
      openapi: '3.1.0',
      info: { title: 'Things', version: '1', 'x-domain': 'things' },
      servers: [{ url: 'http://localhost:1080/things' }],
      paths: {
        '/things/{thingId}': {
          parameters: [{ name: 'thingId', in: 'path', required: true, schema: { type: 'string' } }],
          get: { operationId: 'getThing', responses: ok('Thing') },
          put: { operationId: 'replaceThing', responses: ok('Thing') },
        },
      },
      components: { schemas: { Thing: { type: 'object', properties: { id: { type: 'string' } } } } },
    },
  }],
}, 'docs');

/** What registering the routes warns, with these registered first. */
const warnings = (routes) => {
  const said = [];
  const { log, warn } = console;
  console.log = () => {}; console.warn = (message) => said.push(message);
  try {
    const store = createMemoryStore();
    registerAllRoutes(routes, apiSpecsFromDocs(docs), 'http://x', [], [], { store, instance: createInstance({ store }) });
  } finally { console.log = log; console.warn = warn; }
  return said.filter((message) => message.includes('Unsupported method'));
};

test('a PUT the route generator has no handler for is warned about', () => {
  assert.deepStrictEqual(warnings(new Map()), ['    Warning: Unsupported method PUT on item /things/things/{thingId}']);
});

test('a PUT another route already serves is not', () => {
  const routes = new Map();
  addRoute(routes, 'PUT', '/things/things/:thingId', () => new Response(null, { status: 204 }));
  assert.deepStrictEqual(warnings(routes), []);
});
