/**
 * Unit tests for release/release.js
 *
 * The release, on a build: the environment's overlay, which changes only how
 * callers sign in; its values for every `${VAR}`; and the sign-in every domain
 * API requires, worked out once.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { release } from '../../../src/release/release.js';
import { doc } from '../../helpers/docs.js';

// Built: the framework's default sign-in, and no API requiring it yet.
const SCHEMES = 'packages/@codeforamerica/blueprint-core/components/security-schemes.yaml';
const schemes = doc({ callerId: { type: 'apiKey', in: 'header', name: 'X-Caller-Id' } }, { relativePath: SCHEMES, url: 'https://contracts.codeforamerica.org/core/components/security-schemes.yaml', package: '@codeforamerica/blueprint-core', type: 'unknown' });
const api = doc({ openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: {} }, { relativePath: 'domains/intake/intake-openapi.yaml' });
const signIn = (scheme) => ({ overlay: '1.0.0', extends: SCHEMES, actions: [
  { target: '$', update: scheme },
  { target: '$.callerId', remove: true },
] });
const find = (result, path) => result.docs.find((d) => d.relativePath === path).content;

describe('release', () => {
  test('its overlay\'s sign-in, required on every API', () => {
    const production = { overlays: [signIn({ bearerAuth: { type: 'openIdConnect', openIdConnectUrl: 'https://login.example.gov/.well-known/openid-configuration' } })] };
    const result = release([schemes, api], production);
    assert.deepEqual(Object.keys(find(result, SCHEMES)), ['bearerAuth']);
    assert.deepEqual(find(result, api.relativePath).security, [{ bearerAuth: [] }]);
  });

  test('no overlay: the build\'s sign-in, required on every API', () => {
    assert.deepEqual(find(release([schemes, api]), api.relativePath).security, [{ callerId: [] }]);
  });

  test('refuses an overlay that changes anything but how callers sign in', () => {
    // What the build generated from a document wouldn't follow the change.
    const servers = { overlays: [{ overlay: '1.0.0', extends: api.relativePath, actions: [{ target: '$', update: { servers: [{ url: 'https://api.example.com' }] } }] }] };
    assert.throws(() => release([schemes, api], servers), /changes only how callers sign in.*domains\/intake\/intake-openapi\.yaml/);
  });

  test('refuses an overlay action that doesn\'t apply, naming it', () => {
    // A typo in its file would otherwise leave the build's sign-in in place.
    const typo = { overlays: [{ overlay: '1.0.0', extends: 'https://contracts.codeforamerica.org/core/components/security-scheme.yaml', actions: [
      { target: '$', update: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    ] }] };
    assert.throws(() => release([schemes, api], typo), /An overlay can't be applied:[\s\S]*security-scheme\.yaml/);
  });

  test('fills in every ${VAR} with its values, in the overlay and the build', () => {
    const placed = doc({ ...api.content, servers: [{ url: '${INTAKE_API_URL}' }] }, { relativePath: api.relativePath });
    const provider = { overlays: [signIn({ bearerAuth: { type: 'openIdConnect', openIdConnectUrl: '${SIGN_IN_URL}' } })],
      envFile: 'INTAKE_API_URL=https://api.example.com\nSIGN_IN_URL=https://login.example.gov/.well-known/openid-configuration\n' };
    const result = release([schemes, placed], provider);
    assert.deepEqual(find(result, api.relativePath).servers, [{ url: 'https://api.example.com' }]);
    assert.equal(find(result, SCHEMES).bearerAuth.openIdConnectUrl, 'https://login.example.gov/.well-known/openid-configuration');
  });

  test('a ${VAR} that is a whole value takes its value\'s type', () => {
    const rules = doc({ policy: { incomeThreshold: { type: 'number', default: '${INCOME_LIMIT}' }, note: 'Under ${INCOME_LIMIT}' } }, { relativePath: 'domains/intake/intake-rules.yaml', type: 'unknown' });
    const result = release([schemes, rules], { envFile: 'INCOME_LIMIT=150\n' });
    assert.equal(find(result, rules.relativePath).policy.incomeThreshold.default, 150);
    assert.equal(find(result, rules.relativePath).policy.note, 'Under 150');
  });

  test('refuses a ${VAR} with no value, naming it', () => {
    const placed = doc({ ...api.content, servers: [{ url: '${INTAKE_API_URL}' }] }, { relativePath: api.relativePath });
    assert.throws(() => release([schemes, placed]), /No value for \$\{INTAKE_API_URL\}/);
  });

  test('the env file: comments and blank lines skipped, quotes stripped', () => {
    const placed = doc({ ...api.content, servers: [{ url: '${INTAKE_API_URL}' }] }, { relativePath: api.relativePath });
    const result = release([schemes, placed], { envFile: '# Production\n\nINTAKE_API_URL="https://api.example.com"\n' });
    assert.deepEqual(find(result, api.relativePath).servers, [{ url: 'https://api.example.com' }]);
  });

  test('env overrides a name the env file declares, and adds no others', () => {
    const placed = doc({ ...api.content, servers: [{ url: '${INTAKE_API_URL}' }, { url: '${HOME}' }] }, { relativePath: api.relativePath });
    const env = { INTAKE_API_URL: 'https://from-the-environment', HOME: '/home/someone' };
    assert.throws(() => release([schemes, placed], { envFile: 'INTAKE_API_URL=https://from-the-file\n', env }), /No value for \$\{HOME\}/);
    const declared = doc({ ...api.content, servers: [{ url: '${INTAKE_API_URL}' }] }, { relativePath: api.relativePath });
    const result = release([schemes, declared], { envFile: 'INTAKE_API_URL=https://from-the-file\n', env });
    assert.deepEqual(find(result, api.relativePath).servers, [{ url: 'https://from-the-environment' }]);
  });
});
