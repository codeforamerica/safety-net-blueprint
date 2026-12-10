/**
 * Unit tests for build/targets.js
 *
 * An action naming a JSONPath but no file has to be matched to documents.
 * Resolving to several without a disambiguator applies to nothing and says
 * why — silently patching an arbitrary one would be worse than not patching.
 *
 * Ported from the CLI's target-api / target-version tests, which drove the
 * same logic through temp directories; here the document set is built
 * directly, since that is what the pass takes.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { resolveActionTargets } from '../../../src/build/targets.js';
import { applyOverlays } from '../../../src/build/overlays.js';
import { doc } from '../../helpers/docs.js';

/**
 * @param {string} relativePath
 * @param {object} [options]
 * @param {string} [options.apiId] - info.x-api, the API it declares within its domain
 * @param {object} [options.paths] - paths object
 * @returns {import('../../../types.js').Doc}
 */
const apiSpec = (relativePath, { apiId, paths = { '/items': { get: {} } } } = {}) => doc(
  { openapi: '3.1.0', info: { title: 'Test', version: '1.0.0', ...(apiId ? { 'x-api': apiId } : {}) }, paths },
  { relativePath, type: 'openapi' }
);

describe('resolveActionTargets — explicit files', () => {
  test('matches a document by relative path', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const { targets, warnings } = resolveActionTargets(
      { target: '$.paths', file: 'domains/intake/intake-openapi.yaml', update: {} },
      [intake, eligibility]
    );

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });

  test('matches a JSON Schema by its canonical $id', () => {
    // A schema can be addressed without knowing path conventions.
    const schema = doc(
      { $id: 'https://blueprint.codeforamerica.org/base/schemas/events.yaml', $defs: { Event: {} } },
      { relativePath: 'base/schemas/events.yaml', type: 'schema' }
    );

    const { targets } = resolveActionTargets(
      { target: '$.$defs', file: 'https://blueprint.codeforamerica.org/base/schemas/events.yaml', update: {} },
      [schema]
    );

    assert.deepEqual(targets, [schema]);
  });

  test('is an error when a named file does not contain the target', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, errors } = resolveActionTargets(
      { target: '$.webhooks', file: 'domains/intake/intake-openapi.yaml', update: {} },
      [intake]
    );

    assert.deepEqual(targets, []);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /does not exist in specified file/);
  });

  test('accepts a list of files', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const { targets } = resolveActionTargets(
      {
        target: '$.paths',
        files: ['domains/intake/intake-openapi.yaml', 'domains/eligibility/eligibility-openapi.yaml'],
        update: {},
      },
      [intake, eligibility]
    );

    assert.equal(targets.length, 2);
  });
});

describe('resolveActionTargets — target-api', () => {
  test('matches the spec declaring that x-api', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { apiId: 'intake' });
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml', { apiId: 'eligibility' });

    const { targets, warnings } = resolveActionTargets(
      { target: '$.paths', 'target-api': 'eligibility', update: {} },
      [intake, eligibility]
    );

    assert.deepEqual(targets, [eligibility]);
    assert.deepEqual(warnings, []);
  });

  test('is an error when no spec declares that x-api', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { apiId: 'intake' });

    const { targets, errors } = resolveActionTargets(
      { target: '$.paths', 'target-api': 'nonexistent', update: {} },
      [intake]
    );

    assert.deepEqual(targets, []);
    assert.match(errors[0], /none passed target-api\/target-version filters/);
  });
});

describe('resolveActionTargets — target-version', () => {
  test('matches the -vN suffix', () => {
    const v1 = apiSpec('domains/intake/intake-openapi.yaml');
    const v2 = apiSpec('domains/intake/intake-openapi-v2.yaml');

    const { targets } = resolveActionTargets(
      { target: '$.paths', 'target-version': 2, update: {} },
      [v1, v2]
    );

    assert.deepEqual(targets, [v2]);
  });

  test('no suffix means version 1', () => {
    const v1 = apiSpec('domains/intake/intake-openapi.yaml');
    const v2 = apiSpec('domains/intake/intake-openapi-v2.yaml');

    const { targets } = resolveActionTargets(
      { target: '$.paths', 'target-version': 1, update: {} },
      [v1, v2]
    );

    assert.deepEqual(targets, [v1]);
  });
});

describe('resolveActionTargets — ambiguity', () => {
  test('a single match needs no disambiguator', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, warnings } = resolveActionTargets({ target: '$.paths', update: {} }, [intake]);

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });

  test('several matches without a disambiguator is an error naming them', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const { targets, errors } = resolveActionTargets({ target: '$.paths', update: {} }, [intake, eligibility]);

    assert.deepEqual(targets, []);
    assert.match(errors[0], /exists in multiple files/);
    assert.match(errors[0], /intake-openapi\.yaml/);
    assert.match(errors[0], /eligibility-openapi\.yaml/);
  });

  test('no match at all is an error saying the target exists nowhere', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, errors } = resolveActionTargets({ target: '$.webhooks', update: {} }, [intake]);

    assert.deepEqual(targets, []);
    assert.match(errors[0], /does not exist in any file/);
  });

  test('an action with no target resolves to nothing, silently', () => {
    const { targets, warnings } = resolveActionTargets({ update: {} }, [apiSpec('a.yaml')]);

    assert.deepEqual(targets, []);
    assert.deepEqual(warnings, []);
  });
});

describe('resolveActionTargets — add actions', () => {
  test('an add matches on the parent path, since it creates the final segment', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, warnings } = resolveActionTargets(
      { target: '$.paths./items/{id}/approve', add: { post: {} } },
      [intake]
    );

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });

  test('an add is an error when the parent path is missing from the named file', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, errors } = resolveActionTargets(
      { target: '$.webhooks.onItemApproved', add: {}, file: 'domains/intake/intake-openapi.yaml' },
      [intake]
    );

    assert.deepEqual(targets, []);
    assert.match(errors[0], /does not exist in specified file/);
  });

  test('`$`, the whole document, is in every document', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, warnings } = resolveActionTargets(
      { target: '$', update: { webhooks: {} }, file: 'domains/intake/intake-openapi.yaml' },
      [intake]
    );

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });
});

describe('naming a file by its URL', () => {
  const URL = 'https://blueprint.codeforamerica.org/base/components/security-schemes.yaml';
  const schemes = doc({ callerId: { type: 'apiKey' } }, {
    relativePath: 'packages/@codeforamerica/blueprint-core/components/security-schemes.yaml', url: URL, type: 'unknown',
  });

  test("matches the file with that URL, wherever the set has it, even with no $id", () => {
    const { targets, warnings } = resolveActionTargets({ target: '$.callerId', files: URL, remove: true }, [schemes]);
    assert.deepEqual(targets, [schemes]);
    assert.deepEqual(warnings, []);
  });

  test('a framework file named by its old base/ path still matches, with a warning to use its URL', () => {
    const { targets, warnings } = resolveActionTargets(
      { target: '$.callerId', files: 'base/components/security-schemes.yaml', remove: true }, [schemes]);
    assert.deepEqual(targets, [schemes]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /base\/components\/security-schemes\.yaml names a framework file by its old path; name it by its URL, https:\/\/blueprint\.codeforamerica\.org\/base\/components\/security-schemes\.yaml/);
  });
});

describe('applyOverlays — an action that applies to nothing', () => {
  test('stops the build, listing every such action', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');
    const overlay = { overlay: '1.0.0', actions: [
      { target: '$.paths', update: {}, description: 'both have paths' },
      { target: '$.webhooks', update: {}, description: 'none has webhooks' },
    ] };
    assert.throws(() => applyOverlays([intake, eligibility], [overlay]),
      (error) => /An overlay action applies to no document/.test(error.message)
        && /exists in multiple files/.test(error.message) && /does not exist in any file/.test(error.message));
  });
});
