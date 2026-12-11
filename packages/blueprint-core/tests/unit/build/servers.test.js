/**
 * Unit tests for build/servers.js
 *
 * Where an API is deployed differs by environment, so the build gives every
 * OpenAPI document one server, a `${VAR}` each environment's env file sets.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addServers, addressVariableOf } from '../../../src/build/servers.js';
import { doc, only } from '../../helpers/docs.js';

const api = (domain, extra = {}) => ({ openapi: '3.1.0', info: { title: 'T', version: '1.0.0', 'x-domain': domain }, paths: {}, ...extra });

describe('addServers', () => {
  test('every API in a context is at the variable named for it', () => {
    const result = addServers([
      doc(api('intake'), { relativePath: 'domains/intake/intake-openapi.yaml' }),
      doc(api('decision-support'), { relativePath: 'domains/decision-support/decision-support-suggestions-openapi.yaml' }),
    ]);
    assert.deepEqual(result.docs.map((d) => d.content.servers), [
      [{ url: '${INTAKE_URL}' }],
      [{ url: '${DECISION_SUPPORT_URL}' }],
    ]);
    assert.deepEqual(result.warnings, []);
  });

  test('an adapter is a service of its own, named for its API', () => {
    const adapter = doc(api('eligibility', { 'x-relationship': { type: 'external' } }), { relativePath: 'domains/eligibility/eligibility-adapter-openapi.yaml' });
    assert.deepEqual(only(addServers([adapter])).servers, [{ url: '${ELIGIBILITY_ADAPTER_URL}' }]);
  });

  test('servers a document declares are replaced, with a warning', () => {
    const own = doc(api('intake', { servers: [{ url: 'https://api.example.com/intake', description: 'Production server' }] }),
      { relativePath: 'domains/intake/intake-openapi.yaml' });
    const result = addServers([own]);
    assert.deepEqual(only(result).servers, [{ url: '${INTAKE_URL}' }]);
    assert.match(result.warnings[0], /domains\/intake\/intake-openapi\.yaml declares servers; the build replaces them with \$\{INTAKE_URL\}/);
  });

  test('the server goes after info, where OpenAPI documents put it', () => {
    assert.deepEqual(Object.keys(only(addServers([doc(api('intake'), { relativePath: 'domains/intake/intake-openapi.yaml' })]))),
      ['openapi', 'info', 'servers', 'paths']);
  });

  test('a document already given its server is left as it is', () => {
    const built = doc(api('intake', { servers: [{ url: '${INTAKE_URL}' }] }), { relativePath: 'domains/intake/intake-openapi.yaml' });
    const result = addServers([built]);
    assert.equal(result.docs[0], built);
    assert.deepEqual(result.warnings, []);
  });

  test('other documents, and a document with no context, are untouched', () => {
    const machine = doc({ domain: 'intake', machines: [] }, { relativePath: 'domains/intake/intake-state-machine.yaml', type: 'state-machine' });
    const contextless = doc({ openapi: '3.1.0', info: { title: 'T', version: '1.0.0' }, paths: {} }, { relativePath: 'misc-openapi.yaml' });
    const result = addServers([machine, contextless]);
    assert.equal(result.docs[0], machine);
    assert.equal(result.docs[1], contextless);
  });
});

describe('addressVariableOf', () => {
  test('upper-cases the name, with dashes as underscores, and _URL after', () => {
    assert.equal(addressVariableOf(doc(api('identity-access'), { relativePath: 'domains/identity-access/users-openapi.yaml' })), 'IDENTITY_ACCESS_URL');
  });
});
