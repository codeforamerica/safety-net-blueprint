/**
 * Build a Postman collection from a contract set.
 *
 * Requests are derived from each spec's endpoints and filled with the records
 * a mock server seeds from the same set — its mock data and config catalogs —
 * so an imported collection exercises a running mock without anyone
 * hand-writing bodies, and its ids name records the mock holds. State
 * machines contribute an ordered sequence of RPC calls that walks an object
 * through its lifecycle.
 *
 * Nothing here reads the filesystem: every document it needs — specs, seed
 * examples, state machines — is in the set it is given.
 */

import { extractDomain, fileNameOf } from '../contract-types.js';
import { buildExamples } from '../examples.js';
import { readConfigs } from '../contract-readers.js';
import { resolveRef } from '../ref-lookup.js';
import { valueList } from '../schema-values.js';

/**
 * The set's state machine documents, for the duration of one build.
 *
 * Module-level rather than threaded through every helper: the lookups happen
 * several layers down and passing it would add a parameter to a dozen
 * functions that otherwise have nothing to do with it.
 *
 * @type {object[]}
 */
let stateMachines = [];

/**
 * Path parameter variables: whether a request's URL leaves it in, and a seeded
 * record's value for it, if one filled it anywhere: `tickets.ticketId` →
 * `a1`. Each one a URL leaves in is declared, so a request never names a
 * variable the collection lacks.
 *
 * Module-level for the same reason as `stateMachines`.
 *
 * @type {Map<string, { used: boolean, value: string|null }>}
 */
let pathVariables = new Map();

/**
 * @param {import('../../types.js').Doc[]} docs
 * @param {object} [options]
 * @param {string} [options.baseUrl] - Value of the collection's baseUrl variable
 * @param {string} [options.collectionId] - Preserved across regenerations
 * @returns {object} A Postman v2.1 collection
 */
export function buildPostman(docs, { baseUrl = 'http://localhost:1080', collectionId = null } = {}) {
  stateMachines = docs.filter((doc) => doc.type === 'state-machine').map((doc) => doc.content ?? {});
  records = seededRecords(docs);
  pathVariables = new Map();

  const apiSpecs = docs
    .filter((doc) => doc.type === 'openapi')
    .map((doc) => apiMetadataOf(doc, docs));

  return assembleCollection(apiSpecs, { name: collectionNameOf(docs), baseUrl, collectionId });
}

/**
 * The collection's name: the set's package name, from its own blueprint.yaml,
 * as in `@your-org/tickets API Collection`. A set with no package name gets
 * `API Collection`.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @returns {string}
 */
function collectionNameOf(docs) {
  const name = docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml')?.package;
  return name ? `${name} API Collection` : 'API Collection';
}

/**
 * The records a mock server seeds from the set, by context and then by the
 * schema each one is.
 *
 * The same two sources the mock seeds from: example records, grouped by the
 * schema their key names — the grouping the seeder uses — and config catalog
 * entries, which name their resource in their own context. A request built
 * from one names a record the mock holds, in the shape its API takes. Catalog entries are marked
 * `system`: the mock refuses to delete them.
 *
 * Module-level for the same reason as `contracts`.
 *
 * @type {Record<string, Record<string, Array<{ name: string, data: object, system?: boolean }>>>}
 */
let records = {};

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {Record<string, Record<string, Array<{ name: string, data: object, system?: boolean }>>>}
 */
function seededRecords(docs) {
  const byContext = {};
  for (const [context, bySchema] of Object.entries(buildExamples(docs))) {
    byContext[context] = {};
    for (const [schema, examples] of Object.entries(bySchema)) {
      // Only mock data is stored; an inline example only illustrates.
      const stored = examples.filter((example) => example.source === 'mock-data');
      if (stored.length) byContext[context][schema] = stored.map(({ name, data }) => ({ name, data }));
    }
  }
  for (const config of readConfigs(docs)) {
    for (const { resourceName, entries } of Object.values(config.catalogs)) {
      const seeded = ((byContext[config.domain] ??= {})[resourceName] ??= []);
      for (const entry of entries.filter((e) => e?.id)) {
        // The mock keeps a seeded record of the same id, but still treats it
        // as config-managed.
        const existing = seeded.find((record) => record.data.id === entry.id);
        if (existing) {
          existing.system = true;
          continue;
        }
        seeded.push({
          name: `${resourceName} ${entry.name ?? entry.id}`,
          // `x-` fields annotate an entry and aren't seeded.
          data: Object.fromEntries(Object.entries(entry).filter(([field]) => !field.startsWith('x-'))),
          system: true,
        });
      }
    }
  }
  return byContext;
}

/**
 * The schema a response holds records of, by name: the one it names, or for a
 * list, the one its items name. A list wraps its items in `allOf` alongside
 * the shared pagination schema, so they are not always a direct property.
 *
 * @param {object} spec - The OpenAPI document
 * @param {object|null} responseSchema
 * @returns {string|null}
 */
function recordSchemaOf(spec, responseSchema) {
  const name = responseSchema?.$ref?.match(/^#\/components\/schemas\/([^/]+)$/)?.[1];
  if (!name) return null;
  return listItemsOf(spec, name) ?? name;
}

/**
 * The schema a list schema's items name, or null when it isn't a list.
 *
 * @param {object} spec
 * @param {string} name - A schema in `components.schemas`
 * @returns {string|null}
 */
function listItemsOf(spec, name) {
  const schema = spec.components?.schemas?.[name];
  for (const candidate of [schema, ...(schema?.allOf ?? [])]) {
    const items = candidate?.properties?.items?.items?.$ref?.match(/^#\/components\/schemas\/([^/]+)$/)?.[1];
    if (items) return items;
  }
  return null;
}

/**
 * What the request builders need from one spec.
 *
 * Paths are prefixed with the server's base path, because that is the URL a
 * request actually goes to. The rest is the operation detail each request
 * template reads: parameters to fill, a request schema to build a body from,
 * a response schema to assert against.
 *
 * Parameters are almost always `$ref`s into a shared component library, so
 * they are followed here: a request template needs the parameter's name and
 * enum to fill it in, and `{ $ref }` carries neither.
 *
 * @param {import('../../types.js').Doc} doc - An OpenAPI document
 * @param {import('../../types.js').Doc[]} docs - The set, for following refs
 * @returns {{ name: string, title: string, endpoints: object[] }}
 */
function apiMetadataOf(doc, docs) {
  const spec = doc.content ?? {};
  const name = fileNameOf(doc.path, '-openapi.yaml');
  const refs = new Map(doc.refs.map((entry) => [entry.ref, entry]));

  const deref = (param) => {
    if (!param?.$ref) return param;
    const entry = refs.get(param.$ref);
    if (entry && !entry.external && entry.target) return entry.target;
    const external = resolveRef(param.$ref, docs, doc.relativePath);
    return external && Object.keys(external).length ? external : param;
  };

  // The path the API is under, from the address the build gave it.
  const base = doc.model.servers[0]?.base ?? '';

  const responseOf = (operation, method) =>
    operation?.responses?.[method === 'post' ? '201' : '200']?.content?.['application/json']?.schema ?? null;

  // The schema a path's records are. An operation that returns none — a
  // delete, a transition — acts on the record its path's GET returns, or for
  // a transition, its parent path's.
  const schemaAt = (path) => {
    const item = spec.paths?.[path];
    return recordSchemaOf(spec, responseOf(item?.get, 'get')) ?? recordSchemaOf(spec, responseOf(item?.patch, 'patch'));
  };

  const context = doc.domain ?? extractDomain(spec);
  const endpoints = [];
  for (const [path, pathItem] of Object.entries(spec.paths ?? {})) {
    const pathParameters = pathItem?.parameters ?? [];

    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const operation = pathItem?.[method];
      if (!operation) continue;

      const success = method === 'post' ? '201' : '200';
      endpoints.push({
        context,
        // OpenAPI paths are relative to the server's address, so the base
        // path goes in front of every one, even one that begins with the same
        // word: the tickets API's `/tickets` is at `/tickets/tickets`.
        path: `${base}${path}`,
        // The resource is the spec's own top-level path, not the URL's: the
        // base path every endpoint in the API shares is not a resource.
        resource: path.split('/').filter(Boolean)[0],
        // Whether it returns a page of records. A path parameter doesn't make
        // an endpoint an item: `/transcripts/{transcriptId}/entries` is a list.
        list: Boolean(listItemsOf(spec, responseOf(operation, method)?.$ref?.split('/').pop())),
        schema: recordSchemaOf(spec, responseOf(operation, method))
          ?? schemaAt(path)
          ?? (/\}\/[^/{}]+$/.test(path) ? schemaAt(path.replace(/\/[^/{}]+$/, '')) : null),
        method: method.toUpperCase(),
        operationId: operation.operationId,
        summary: operation.summary,
        parameters: [...pathParameters, ...(operation.parameters ?? [])].map(deref),
        sortable: operation['x-sortable'],
        requestSchema: operation.requestBody?.content?.['application/json']?.schema ?? null,
        responseSchema: operation.responses?.[success]?.content?.['application/json']?.schema ?? null,
      });
    }
  }

  return { name, title: spec.info?.title ?? name, context, endpoints };
}

/**
 * Assemble the collection: a folder per context, holding a folder per
 * resource, plus the variables.
 *
 * A context's APIs share its resource folders, since a context's routes are
 * one namespace: the tickets API's tickets and the tickets rules API's
 * evaluate endpoint under `/tickets` are one folder. Two contexts' are
 * two, as are their variables, which are named with the context:
 * `{{tickets.ticketId}}`.
 *
 * @param {{ name: string, title: string, context: string }[]} apiSpecs
 * @param {{ name: string, baseUrl: string, collectionId: string|null }} options
 * @returns {object}
 */
function assembleCollection(apiSpecs, { name, baseUrl, collectionId }) {
  const collection = {
    info: {
      name,
      description: 'Auto-generated from OpenAPI specifications',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      _postman_id: collectionId || uuid()
    },
    item: [],
    variable: [
      {
        key: 'baseUrl',
        value: baseUrl,
        type: 'string'
      }
    ]
  };

  // context → its folder, and resource → its folder within it
  const contextFolders = new Map();
  const resourceFolders = new Map();
  const variables = new Map();

  for (const api of apiSpecs) {
    const { folders, callerId } = generateApiRequests(api);

    if (!contextFolders.has(api.context)) {
      const folder = { name: api.context, item: [] };
      contextFolders.set(api.context, folder);
      collection.item.push(folder);
    }

    for (const { resourceName, items: requests } of folders) {
      const folderName = capitalize(resourceName);

      const key = `${api.context}/${resourceName}`;
      if (!resourceFolders.has(key)) {
        const folder = { name: folderName, item: [], description: api.title };
        resourceFolders.set(key, folder);
        contextFolders.get(api.context).item.push(folder);
      }
      resourceFolders.get(key).item.push(...requests);
    }

    // Add callerId variable if this API has state machine transitions
    const callerVar = variableOf(api.context, 'callerId');
    if (callerId && !variables.has(callerVar)) {
      variables.set(callerVar, callerId);
    }
  }

  const used = [...pathVariables].filter(([, v]) => v.used).map(([key, v]) => [key, v.value]);
  for (const [key, value] of [...used, ...variables]) {
    collection.variable.push({ key, value: value ?? '', type: 'string' });
  }

  return collection;
}

/**
 * A collection variable's name: the context's, then the variable's own.
 *
 * @param {string} context
 * @param {string} name
 * @returns {string}
 */
function variableOf(context, name) {
  return `${context}.${name}`;
}

/**
 * A v4 UUID for the collection, when there is no existing one to preserve.
 *
 * @returns {string}
 */
function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

// =============================================================================
// State Machine Support
// =============================================================================

/**
 * The state machine a context declares for an object, normalized, or null.
 * A context can declare one machine per object — a ticket and its
 * comments — so the object picks which.
 * Returns a flat object with domain, object, initialState, actions, guards.
 *
 * @param {string} context
 * @param {string|null} object - The schema the transitions act on
 */
function loadStateMachine(context, object) {
  for (const doc of stateMachines) {
    if (doc.domain !== context || !Array.isArray(doc.machines)) continue;
    const machine = doc.machines.find((m) => m.object === object);
    if (machine) {
      return {
        domain: doc.domain,
        object: machine.object,
        initialState: machine.initialState,
        actions: machine.actions || [],
        guards: [...(doc.guards || []), ...(machine.guards || [])],
      };
    }
  }
  return null;
}

function actionFromStates(action) {
  const from = action.transition?.from;
  if (!from) return [];
  return Array.isArray(from) ? from : [from];
}

/**
 * BFS over actions to find an ordering that covers every action at least once.
 * Returns an array of action ids in execution order.
 */
function computeActionOrder(stateMachine, startState) {
  const actions = stateMachine.actions || [];
  if (actions.length === 0) return [];

  const allIds = new Set(actions.filter(a => a.transition?.from).map(a => a.id));
  if (allIds.size === 0) return [];

  const queue = [{ currentState: startState, path: [], covered: new Set() }];
  const visited = new Map();
  let bestPath = [];

  while (queue.length > 0) {
    const { currentState, path, covered } = queue.shift();

    if (covered.size === allIds.size) return path;
    if (covered.size > bestPath.length) bestPath = path;

    for (const a of actions) {
      const froms = actionFromStates(a);
      if (froms.length === 0 || !froms.includes(currentState)) continue;

      const nextState = a.transition?.to ?? currentState;
      const newCovered = new Set(covered);
      newCovered.add(a.id);

      const key = `${nextState}|${[...newCovered].sort().join(',')}`;
      if (visited.has(key)) continue;
      visited.set(key, true);

      queue.push({ currentState: nextState, path: [...path, a.id], covered: newCovered });
    }
  }

  return bestPath;
}

/**
 * Pick the best example for RPC execution and determine the caller ID.
 * Returns { example, callerId, transitionOrder }.
 */
function planRpcExecution(stateMachine, examples) {
  const actions = stateMachine.actions || [];
  const initialState = stateMachine.initialState;
  const standardOrder = computeActionOrder(stateMachine, initialState);

  const initialExample = examples.find(e => e.data.status === initialState);
  if (initialExample) {
    const callerId = initialExample.data.assignedToId || 'postman-test-user';
    return { example: initialExample, callerId, transitionOrder: standardOrder };
  }

  for (const example of examples) {
    const exState = example.data.status;
    if (!exState) continue;
    const hasAction = actions.some(a => actionFromStates(a).includes(exState));
    if (!hasAction) continue;
    const order = computeActionOrder(stateMachine, exState);
    if (order && order.length > 0) {
      const callerId = example.data.assignedToId || 'postman-test-user';
      return { example, callerId, transitionOrder: order };
    }
  }

  const callerId = examples[0]?.data?.assignedToId || 'postman-test-user';
  return { example: examples[0], callerId, transitionOrder: standardOrder };
}

// =============================================================================
// Test Script Generation
// =============================================================================

/**
 * Generate basic test script for a CRUD request
 */
function generateTestScript(method, endpoint) {
  const tests = [];

  // Status code test based on method
  if (method === 'GET') {
    tests.push(`pm.test("Status code is 200", function () {`);
    tests.push(`    pm.response.to.have.status(200);`);
    tests.push(`});`);
    tests.push(``);
    tests.push(`pm.test("Response is JSON", function () {`);
    tests.push(`    pm.response.to.be.json;`);
    tests.push(`});`);

    // List endpoint tests
    if (endpoint.list) {
      tests.push(``);
      tests.push(`pm.test("Response has required list properties", function () {`);
      tests.push(`    const jsonData = pm.response.json();`);
      tests.push(`    pm.expect(jsonData).to.have.property('items');`);
      tests.push(`    pm.expect(jsonData).to.have.property('total');`);
      tests.push(`    pm.expect(jsonData).to.have.property('limit');`);
      tests.push(`    pm.expect(jsonData).to.have.property('offset');`);
      tests.push(`    pm.expect(jsonData.items).to.be.an('array');`);
      tests.push(`});`);
    } else {
      // Get by ID tests
      tests.push(``);
      tests.push(`pm.test("Response has id property", function () {`);
      tests.push(`    const jsonData = pm.response.json();`);
      tests.push(`    pm.expect(jsonData).to.have.property('id');`);
      tests.push(`});`);
    }
  } else if (method === 'POST') {
    tests.push(`pm.test("Status code is 201", function () {`);
    tests.push(`    pm.response.to.have.status(201);`);
    tests.push(`});`);
    tests.push(``);
    tests.push(`pm.test("Response has id and timestamps", function () {`);
    tests.push(`    const jsonData = pm.response.json();`);
    tests.push(`    pm.expect(jsonData).to.have.property('id');`);
    tests.push(`    pm.expect(jsonData).to.have.property('createdAt');`);
    tests.push(`    pm.expect(jsonData).to.have.property('updatedAt');`);
    tests.push(`});`);
    tests.push(``);
    tests.push(`pm.test("Location header is present", function () {`);
    tests.push(`    pm.response.to.have.header("Location");`);
    tests.push(`});`);
  } else if (method === 'PATCH') {
    tests.push(`pm.test("Status code is 200", function () {`);
    tests.push(`    pm.response.to.have.status(200);`);
    tests.push(`});`);
    tests.push(``);
    tests.push(`pm.test("Response has updatedAt timestamp", function () {`);
    tests.push(`    const jsonData = pm.response.json();`);
    tests.push(`    pm.expect(jsonData).to.have.property('updatedAt');`);
    tests.push(`});`);
  } else if (method === 'DELETE') {
    tests.push(`pm.test("Status code is 204", function () {`);
    tests.push(`    pm.response.to.have.status(204);`);
    tests.push(`});`);
  }

  return tests.join('\n');
}

/**
 * Generate test script for an RPC (state transition) request
 * @param {Object} options
 * @param {boolean} options.expectConflict - If true, expect 409 (unreachable transition)
 */
function generateRpcTestScript({ expectConflict = false } = {}) {
  const tests = [];
  if (expectConflict) {
    tests.push(`pm.test("Status code is 409 (transition not valid from current state)", function () {`);
    tests.push(`    pm.response.to.have.status(409);`);
    tests.push(`});`);
  } else {
    tests.push(`pm.test("Status code is 200", function () {`);
    tests.push(`    pm.response.to.have.status(200);`);
    tests.push(`});`);
    tests.push(``);
    tests.push(`pm.test("Response is JSON with id", function () {`);
    tests.push(`    const jsonData = pm.response.json();`);
    tests.push(`    pm.expect(jsonData).to.have.property('id');`);
    tests.push(`});`);
  }
  return tests.join('\n');
}

// =============================================================================
// Request Helpers
// =============================================================================

/**
 * Create a Postman request object
 */
function createRequest(method, url, body = null, description = '') {
  const request = {
    method,
    header: [],
    url
  };

  if (body) {
    request.header.push({
      key: 'Content-Type',
      value: 'application/json',
      type: 'text'
    });
    request.body = {
      mode: 'raw',
      raw: JSON.stringify(body, null, 2),
      options: {
        raw: {
          language: 'json'
        }
      }
    };
  }

  if (description) {
    request.description = description;
  }

  return request;
}

/**
 * An endpoint's URL, its path parameters as the context's variables:
 * `/tickets/{ticketId}` in tickets is
 * `{{baseUrl}}/tickets/{{tickets.ticketId}}`.
 *
 * `variables` lists the path parameters' own names, in order.
 *
 * @param {{ path: string, context: string }} endpoint
 */
function createPostmanUrl({ path, context }, baseUrl = '{{baseUrl}}') {
  const segments = path.split('/').filter(s => s);
  const pathSegments = [];
  const variables = [];

  for (const segment of segments) {
    if (segment.startsWith('{') && segment.endsWith('}')) {
      const varName = segment.slice(1, -1);
      pathSegments.push(`{{${variableOf(context, varName)}}}`);
      variables.push(varName);
    } else {
      pathSegments.push(segment);
    }
  }

  return {
    raw: `${baseUrl}/${pathSegments.join('/')}`,
    host: [baseUrl],
    path: pathSegments,
    variables,
  };
}

/**
 * Fill a Postman URL's path parameters from a record.
 *
 * On an item path the last parameter is the record's id. A parent parameter
 * is the record's own field of that name — an entry's `transcriptId` — so a
 * nested record is addressed under the parent it belongs to. A parameter the
 * record doesn't carry stays a variable, which the collection then declares.
 *
 * @param {object} url - From createPostmanUrl
 * @param {object|undefined} record
 * @param {{ item?: boolean, seeded?: boolean }} [options] - `item: false` for a
 *   collection path, whose parameters are all parents; `seeded: false` for a
 *   record that isn't one the mock holds, whose values no variable takes
 */
function fillPath(url, record, { item = true, seeded = true } = {}) {
  const values = url.variables.map((name) => record?.[name]);
  if (item && values.length > 0) values[values.length - 1] = record?.id;

  // The variable segments, in order, are the path parameters `variables` names.
  let next = 0;
  const fill = (segment) => {
    const variable = segment.match(/^\{\{(.+)\}\}$/)?.[1];
    if (!variable) return segment;
    const value = values[next++];
    const entry = pathVariables.get(variable) ?? { used: false, value: null };
    pathVariables.set(variable, entry);
    if (value == null) {
      entry.used = true;
      return segment;
    }
    // The variable takes the first seeded record's value for it.
    if (seeded && entry.value == null) entry.value = String(value);
    return String(value);
  };
  const path = url.path.map(fill);
  return { ...url, raw: `${url.host[0]}/${path.join('/')}`, path };
}

/**
 * Capitalize first letter
 */
function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Convert plural to singular (simple)
 */
function singularize(str) {
  return str.endsWith('s') ? str.slice(0, -1) : str;
}

// =============================================================================
// CRUD Request Generators
// =============================================================================

/**
 * Generate requests for a GET list endpoint
 */
function generateListRequests(apiMetadata, endpoint, examples) {
  const requests = [];
  const url = fillPath(createPostmanUrl(endpoint), examples[0]?.data, { item: false });

  // 1. List all (default pagination)
  requests.push({
    name: `List All ${capitalize(apiMetadata.name)}`,
    request: createRequest('GET', {
      ...url,
      query: [
        { key: 'limit', value: '25', description: 'Maximum number of items' },
        { key: 'offset', value: '0', description: 'Number of items to skip' }
      ]
    }),
    event: [{
      listen: 'test',
      script: {
        exec: generateTestScript('GET', endpoint).split('\n')
      }
    }]
  });

  // 2. List with custom pagination
  requests.push({
    name: `List ${capitalize(apiMetadata.name)} (Paginated)`,
    request: createRequest('GET', {
      ...url,
      query: [
        { key: 'limit', value: '2', description: 'Get only 2 items' },
        { key: 'offset', value: '0', description: 'Start from beginning' }
      ]
    }),
    event: [{
      listen: 'test',
      script: {
        exec: generateTestScript('GET', endpoint).split('\n')
      }
    }]
  });

  // 3. Search examples (if q or search parameter exists)
  const searchParam = endpoint.parameters.find(p => p.name === 'q' || p.name === 'search');
  if (searchParam && examples.length > 0) {
    // Get a searchable value from the first example using contains syntax
    const rawValue = examples[0].data.name?.firstName ||
                     examples[0].data.name ||
                     examples[0].data.email?.split('@')[0] ||
                     'test';
    // Use wildcard contains syntax so the mock server's q parser matches
    const searchValue = searchParam.name === 'q' ? `*${rawValue}*` : rawValue;

    requests.push({
      name: `Search ${capitalize(apiMetadata.name)}`,
      request: createRequest('GET', {
        ...url,
        query: [
          { key: searchParam.name, value: searchValue, description: 'Search query (contains match)' },
          { key: 'limit', value: '10', description: 'Maximum results' }
        ]
      }),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('GET', endpoint).split('\n')
        }
      }]
    });
  }

  // 4. Filter examples (if other query params exist)
  for (const param of endpoint.parameters) {
    if (['q', 'search', 'limit', 'offset'].includes(param.name)) {
      continue;
    }

    // `sort` is not a filter — it's an ordering parameter validated against
    // the endpoint's x-sortable allowlist. Generating `?sort=example` would
    // produce a 400 FIELD_NOT_SORTABLE on every migrated list endpoint.
    // Sort coverage lives in the unit/integration tests instead.
    if (param.name === 'sort') {
      continue;
    }

    // Add filter example
    const filterValue = valueList(param.schema)?.[0] || 'example';
    requests.push({
      name: `Filter by ${param.name}`,
      request: createRequest('GET', {
        ...url,
        query: [
          { key: param.name, value: filterValue, description: param.description || `Filter by ${param.name}` }
        ]
      }),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('GET', endpoint).split('\n')
        }
      }]
    });
  }

  return requests;
}

/**
 * Generate requests for a GET by ID endpoint
 */
function generateGetByIdRequests(apiMetadata, endpoint, examples) {
  const requests = [];

  // Create one request per example
  for (const example of examples) {
    const urlWithId = fillPath(createPostmanUrl(endpoint), example.data);

    requests.push({
      name: `Get ${example.name}`,
      request: createRequest('GET', urlWithId),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('GET', endpoint).split('\n')
        }
      }]
    });
  }

  // Add 404 test example
  const notFoundUrl = fillPath(createPostmanUrl(endpoint),
    { ...examples[0]?.data, id: '00000000-0000-0000-0000-000000000000' }, { seeded: false });

  requests.push({
    name: `Get Non-Existent ${capitalize(singularize(apiMetadata.name))} (404)`,
    request: createRequest('GET', notFoundUrl),
    event: [{
      listen: 'test',
      script: {
        exec: [
          'pm.test("Status code is 404", function () {',
          '    pm.response.to.have.status(404);',
          '});',
          '',
          'pm.test("Error response has code and message", function () {',
          '    const jsonData = pm.response.json();',
          '    pm.expect(jsonData).to.have.property(\'code\');',
          '    pm.expect(jsonData).to.have.property(\'message\');',
          '});'
        ]
      }
    }]
  });

  return requests;
}

/**
 * Generate requests for a POST endpoint
 */
function generateCreateRequests(apiMetadata, endpoint, examples) {
  const requests = [];
  const url = fillPath(createPostmanUrl(endpoint), examples[0]?.data, { item: false });

  if (examples.length === 0) {
    return requests;
  }

  // 1. Create with minimal required fields
  const minimalData = { ...examples[0].data };
  delete minimalData.id;
  delete minimalData.createdAt;
  delete minimalData.updatedAt;

  requests.push({
    name: `Create ${capitalize(singularize(apiMetadata.name))}`,
    request: createRequest('POST', url, minimalData,
      `Create a new ${singularize(apiMetadata.name)} with example data`),
    event: [{
      listen: 'test',
      script: {
        exec: generateTestScript('POST', endpoint).split('\n')
      }
    }]
  });

  // 2. Create with different data (if we have multiple examples)
  if (examples.length > 1) {
    const altData = { ...examples[1].data };
    delete altData.id;
    delete altData.createdAt;
    delete altData.updatedAt;

    requests.push({
      name: `Create ${capitalize(singularize(apiMetadata.name))} (Alternative)`,
      request: createRequest('POST', url, altData,
        `Create another ${singularize(apiMetadata.name)} with different data`),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('POST', endpoint).split('\n')
        }
      }]
    });
  }

  return requests;
}

/**
 * Generate requests for a PATCH endpoint
 */
function generateUpdateRequests(apiMetadata, endpoint, examples) {
  const requests = [];

  if (examples.length === 0) {
    return requests;
  }

  const example = examples[0];
  const urlWithId = fillPath(createPostmanUrl(endpoint), example.data);

  // 1. Update single field
  const singleFieldUpdate = {};
  const numericField = Object.keys(example.data).find(key =>
    typeof example.data[key] === 'number' && !['id'].includes(key)
  );
  if (numericField) {
    singleFieldUpdate[numericField] = example.data[numericField] + 100;
  }

  if (Object.keys(singleFieldUpdate).length > 0) {
    requests.push({
      name: `Update ${capitalize(singularize(apiMetadata.name))} - Single Field`,
      request: createRequest('PATCH', urlWithId, singleFieldUpdate,
        `Update a single field of ${example.name}`),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('PATCH', endpoint).split('\n')
        }
      }]
    });
  }

  // 2. Update nested object (if exists)
  const nestedField = Object.keys(example.data).find(key =>
    example.data[key] && typeof example.data[key] === 'object' &&
    !Array.isArray(example.data[key]) &&
    !['id', 'createdAt', 'updatedAt'].includes(key)
  );

  if (nestedField) {
    const nestedUpdate = { [nestedField]: example.data[nestedField] };
    requests.push({
      name: `Update ${capitalize(singularize(apiMetadata.name))} - ${capitalize(nestedField)}`,
      request: createRequest('PATCH', urlWithId, nestedUpdate,
        `Update ${nestedField} of ${example.name}`),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('PATCH', endpoint).split('\n')
        }
      }]
    });
  }

  // 3. Update multiple fields
  const multiFieldUpdate = {};
  let fieldCount = 0;
  for (const [key, value] of Object.entries(example.data)) {
    if (['id', 'createdAt', 'updatedAt'].includes(key) || fieldCount >= 3) {
      continue;
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      multiFieldUpdate[key] = value;
      fieldCount++;
    }
  }

  if (Object.keys(multiFieldUpdate).length > 1) {
    requests.push({
      name: `Update ${capitalize(singularize(apiMetadata.name))} - Multiple Fields`,
      request: createRequest('PATCH', urlWithId, multiFieldUpdate,
        `Update multiple fields of ${example.name}`),
      event: [{
        listen: 'test',
        script: {
          exec: generateTestScript('PATCH', endpoint).split('\n')
        }
      }]
    });
  }

  return requests;
}

/**
 * Generate requests for a DELETE endpoint
 */
function generateDeleteRequests(apiMetadata, endpoint, examples) {
  const requests = [];

  // A config catalog entry can't be deleted: the mock refuses with 409.
  const deletable = examples.filter((example) => !example.system);
  if (deletable.length === 0) {
    return requests;
  }

  const example = deletable[deletable.length - 1]; // Use last example for delete
  const urlWithId = fillPath(createPostmanUrl(endpoint), example.data);

  requests.push({
    name: `Delete ${capitalize(singularize(apiMetadata.name))}`,
    request: createRequest('DELETE', urlWithId,
      null,
      `Delete ${example.name}`),
    event: [{
      listen: 'test',
      script: {
        exec: generateTestScript('DELETE', endpoint).split('\n')
      }
    }]
  });

  return requests;
}

// =============================================================================
// RPC Request Generators
// =============================================================================

/**
 * Generate example body data from an OpenAPI schema definition
 */
function generateExampleBody(schema) {
  if (!schema || !schema.properties) return null;
  const body = {};
  for (const [key, prop] of Object.entries(schema.properties)) {
    switch (prop.type) {
      case 'number':
      case 'integer':
        body[key] = 0;
        break;
      case 'boolean':
        body[key] = true;
        break;
      default:
        body[key] = `example ${key}`;
    }
  }
  return Object.keys(body).length > 0 ? body : null;
}

/**
 * Generate a single RPC request for a state transition endpoint.
 * @param {Object} apiMetadata - API metadata
 * @param {Object} endpoint - The RPC endpoint
 * @param {Object} rpcContext - { example, callerId } from planRpcExecution
 */
function generateRpcRequest(apiMetadata, endpoint, rpcContext, { expectConflict = false } = {}) {
  // Extract trigger name from last path segment (/tasks/{taskId}/claim → claim)
  const pathSegments = endpoint.path.split('/').filter(s => s);
  const triggerName = pathSegments[pathSegments.length - 1];
  const displayName = `${capitalize(triggerName)} ${capitalize(singularize(apiMetadata.name))}`;

  const url = createPostmanUrl(endpoint);

  // Substitute the chosen example's ID into the path parameter
  const urlWithId = fillPath(url, rpcContext.example?.data);

  const body = generateExampleBody(endpoint.requestSchema);

  const request = createRequest('POST', urlWithId, body,
    `Trigger the ${triggerName} transition`);

  // Add X-Caller-Id header with the planned caller ID
  request.header.push({
    key: 'X-Caller-Id',
    value: `{{${variableOf(endpoint.context, 'callerId')}}}`,
    type: 'text'
  });

  const testName = expectConflict ? `${displayName} (409 Conflict)` : displayName;

  return {
    name: testName,
    request,
    event: [{
      listen: 'test',
      script: {
        exec: generateRpcTestScript({ expectConflict }).split('\n')
      }
    }]
  };
}

/**
 * Generate all RPC requests for an API, ordered by valid state machine
 * transition sequence so tests pass when run in order.
 */
function generateOrderedRpcRequests(apiMetadata, rpcEndpoints, examples, stateMachine) {
  if (rpcEndpoints.length === 0) return { requests: [], callerId: null };

  // Build a map of trigger name → endpoint
  const endpointByTrigger = new Map();
  for (const ep of rpcEndpoints) {
    const segments = ep.path.split('/').filter(s => s);
    const trigger = segments[segments.length - 1];
    endpointByTrigger.set(trigger, ep);
  }

  // Plan execution: pick example, caller ID, and transition order
  const rpcContext = planRpcExecution(stateMachine, examples);

  // Order endpoints by the computed transition sequence
  const ordered = [];
  for (const trigger of rpcContext.transitionOrder) {
    const ep = endpointByTrigger.get(trigger);
    if (ep) {
      ordered.push(generateRpcRequest(apiMetadata, ep, rpcContext));
      endpointByTrigger.delete(trigger);
    }
  }

  // Append any RPC endpoints not reachable in the transition sequence.
  // These expect 409 since the resource is no longer in a valid "from" state.
  for (const [, ep] of endpointByTrigger) {
    ordered.push(generateRpcRequest(apiMetadata, ep, rpcContext, { expectConflict: true }));
  }

  return { requests: ordered, callerId: rpcContext.callerId };
}

// =============================================================================
// API Request Generation
// =============================================================================

/**
 * Generate all requests for an API
 */
function generateApiRequests(apiMetadata) {
  // Group endpoints by their top-level resource path (e.g., /tasks, /queues, /events)
  // This ensures multi-resource specs like workflow get separate folders per resource.
  const resourceGroups = new Map();

  // Sort endpoints: GET (list), GET (id), POST (create), PATCH, DELETE
  // RPC endpoints (POST on item sub-paths) are collected separately for ordering.
  const sortedEndpoints = [...apiMetadata.endpoints].sort((a, b) => {
    const order = { GET: 0, POST: 1, PATCH: 2, DELETE: 3 };
    const aOrder = order[a.method] ?? 999;
    const bOrder = order[b.method] ?? 999;
    if (aOrder !== bOrder) return aOrder - bOrder;

    // GET list before GET by ID
    if (a.method === 'GET' && b.method === 'GET') {
      return a.path.includes('{') ? 1 : -1;
    }
    return 0;
  });

  for (const endpoint of sortedEndpoints) {
    // Skip endpoints that don't return JSON (e.g., SSE streams, file downloads)
    if (endpoint.method === 'GET' && !endpoint.responseSchema) {
      continue;
    }

    // Skip /me singleton endpoints — they require auth context not available in the generic collection
    if (endpoint.path.endsWith('/me')) {
      continue;
    }

    const resource = endpoint.resource;
    if (!resourceGroups.has(resource)) {
      resourceGroups.set(resource, { items: [], rpcEndpoints: [] });
    }
    const group = resourceGroups.get(resource);

    const displayMeta = { ...apiMetadata, name: resource };
    const isItem = endpoint.path.includes('{');
    // Sub-collection POSTs (path ends with a plural noun after a {param}) are CRUD creates,
    // not state machine transitions. Only classify POST as RPC when the last segment is singular
    // (a verb/action name like "submit", "open", "close") — never when it ends with 's'.
    const endsWithPluralNoun = /\/[a-z][a-z0-9_-]*s$/.test(endpoint.path.trimEnd());
    const isRpc = endpoint.method === 'POST' && isItem && !endsWithPluralNoun;

    // The records of the schema this endpoint returns or acts on
    const examples = records[apiMetadata.context]?.[endpoint.schema] ?? [];

    let requests = [];

    if (endpoint.method === 'GET' && endpoint.list) {
      requests = generateListRequests(displayMeta, endpoint, examples);
    } else if (endpoint.method === 'GET') {
      requests = generateGetByIdRequests(displayMeta, endpoint, examples);
    } else if (endpoint.method === 'POST' && !isRpc) {
      // A collection or a sub-collection: `/transcripts/{transcriptId}/entries`
      requests = generateCreateRequests(displayMeta, endpoint, examples);
    } else if (isRpc) {
      group.rpcEndpoints.push(endpoint);
      continue; // handled below
    } else if (endpoint.method === 'PATCH' && isItem) {
      requests = generateUpdateRequests(displayMeta, endpoint, examples);
    } else if (endpoint.method === 'DELETE' && isItem) {
      requests = generateDeleteRequests(displayMeta, endpoint, examples);
    }

    group.items.push(...requests);
  }

  // Generate RPC requests per resource group
  const folders = [];
  let callerId = null;

  for (const [resourceName, group] of resourceGroups) {
    const displayMeta = { ...apiMetadata, name: resourceName };

    // Transitions by the object they act on: a resource's own, and a nested
    // resource's, each walked with its own machine and records.
    const rpcBySchema = Map.groupBy(group.rpcEndpoints, (ep) => ep.schema);
    for (const [schema, rpcEndpoints] of rpcBySchema) {
      const stateMachine = loadStateMachine(apiMetadata.context, schema);
      const rpcExamples = records[apiMetadata.context]?.[schema] ?? [];
      if (stateMachine) {
        const result = generateOrderedRpcRequests(displayMeta, rpcEndpoints, rpcExamples, stateMachine);
        group.items.push(...result.requests);
        callerId ??= result.callerId;
      } else {
        const rpcContext = { example: rpcExamples[0], callerId: 'postman-test-user' };
        callerId ??= rpcContext.callerId;
        for (const ep of rpcEndpoints) {
          group.items.push(generateRpcRequest(displayMeta, ep, rpcContext));
        }
      }
    }

    folders.push({ resourceName, items: group.items });
  }

  return { folders, callerId };
}
