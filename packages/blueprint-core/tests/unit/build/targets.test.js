/**
 * Unit tests for build/targets.js
 *
 * An action names a JSONPath but no file, so it has to be matched to a
 * document: the one its overlay extends, the one in the context its overlay
 * names with x-domain, or else the one in the set where its path exists.
 * Resolving to several applies to nothing and says why — silently patching an
 * arbitrary one would be worse than not patching.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { resolveActionTargets, overlayTargetErrors } from '../../../src/build/targets.js';
import { applyOverlays } from '../../../src/build/overlays.js';
import { doc } from '../../helpers/docs.js';

/**
 * @param {string} relativePath
 * @param {object} [options]
 * @param {string} [options.domain] - info.x-domain
 * @param {object} [options.paths] - paths object
 * @returns {import('../../../types.js').Doc}
 */
const apiSpec = (relativePath, { domain, paths = { '/items': { get: {} } } } = {}) => doc(
  { openapi: '3.1.0', info: { title: 'Test', version: '1.0.0', ...(domain ? { 'x-domain': domain } : {}) }, paths },
  { relativePath, type: 'openapi' }
);

describe('resolveActionTargets — extends', () => {
  test('matches the document the overlay extends, by relative path', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const { targets, warnings } = resolveActionTargets(
      { target: '$.paths', update: {} },
      [intake, eligibility],
      { extends: 'domains/intake/intake-openapi.yaml' },
    );

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });

  test('matches a JSON Schema by its canonical $id', () => {
    // A schema can be addressed without knowing path conventions.
    const schema = doc(
      { $id: 'https://blueprint.codeforamerica.org/core/defs/events.yaml', $defs: { Event: {} } },
      { relativePath: 'base/schemas/events.yaml', type: 'schema' }
    );

    const { targets } = resolveActionTargets(
      { target: '$.$defs', update: {} }, [schema], { extends: 'https://blueprint.codeforamerica.org/core/defs/events.yaml' });

    assert.deepEqual(targets, [schema]);
  });

  test('is an error when the extended file does not contain the target', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, errors } = resolveActionTargets(
      { target: '$.webhooks', update: {} }, [intake], { extends: 'domains/intake/intake-openapi.yaml' });

    assert.deepEqual(targets, []);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Target \$\.webhooks does not exist in domains\/intake\/intake-openapi\.yaml, which the overlay extends/);
  });

  test('`$`, the whole document, is in every document', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, warnings } = resolveActionTargets(
      { target: '$', update: { webhooks: {} } }, [intake], { extends: 'domains/intake/intake-openapi.yaml' });

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });
});

describe('resolveActionTargets — x-domain', () => {
  test('matches the one document of that context where the path exists', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml', { domain: 'eligibility' });

    const { targets, errors } = resolveActionTargets(
      { target: '$.paths', update: {} }, [intake, eligibility], { 'x-domain': 'eligibility' });

    assert.deepEqual(targets, [eligibility]);
    assert.deepEqual(errors, []);
  });

  test("works however a package lays out its files: the context, not the path, is named", () => {
    const moved = apiSpec('packages/@x/eligibility/api/v1.yaml', { domain: 'eligibility' });
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });

    const { targets } = resolveActionTargets({ target: '$.paths', update: {} }, [intake, moved], { 'x-domain': 'eligibility' });
    assert.deepEqual(targets, [moved]);
  });

  test('two documents of the context with the path is an error naming both', () => {
    const own = apiSpec('domains/communication/communication-openapi.yaml', { domain: 'communication' });
    const sessions = apiSpec('domains/communication/communication-sessions-openapi.yaml', { domain: 'communication' });

    const { targets, errors } = resolveActionTargets({ target: '$.paths', update: {} }, [own, sessions], { 'x-domain': 'communication' });

    assert.deepEqual(targets, []);
    assert.match(errors[0], /exists in 2 files \(domains\/communication\/communication-openapi\.yaml, domains\/communication\/communication-sessions-openapi\.yaml\)\. Name the one file the overlay changes with extends, or narrow the path/);
  });

  test('a path no document of the context has is an error naming the context', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });
    const { errors } = resolveActionTargets({ target: '$.webhooks', update: {} }, [intake], { 'x-domain': 'intake' });
    assert.match(errors[0], /Target \$\.webhooks does not exist in any file of intake/);
  });
});

describe('resolveActionTargets — neither', () => {
  test('a single match needs nothing more', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, warnings } = resolveActionTargets({ target: '$.paths', update: {} }, [intake]);

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(warnings, []);
  });

  test('several matches is an error naming them, and what to add', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');
    const eligibility = apiSpec('domains/eligibility/eligibility-openapi.yaml');

    const { targets, errors } = resolveActionTargets({ target: '$.paths', update: {} }, [intake, eligibility]);

    assert.deepEqual(targets, []);
    assert.match(errors[0], /exists in 2 files/);
    assert.match(errors[0], /intake-openapi\.yaml/);
    assert.match(errors[0], /eligibility-openapi\.yaml/);
    assert.match(errors[0], /Name the context the overlay changes with x-domain, or the one file with extends/);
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

  test('an add is an error when the parent path is missing from the extended file', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml');

    const { targets, errors } = resolveActionTargets(
      { target: '$.webhooks.onItemApproved', add: {} }, [intake], { extends: 'domains/intake/intake-openapi.yaml' });

    assert.deepEqual(targets, []);
    assert.match(errors[0], /does not exist in domains\/intake\/intake-openapi\.yaml/);
  });
});

describe('extends naming a file by its URL', () => {
  const URL = 'https://blueprint.codeforamerica.org/core/components/security-schemes.yaml';
  const schemes = doc({ callerId: { type: 'apiKey' } }, {
    relativePath: 'packages/@codeforamerica/blueprint-core/components/security-schemes.yaml', url: URL, package: '@codeforamerica/blueprint-core', type: 'unknown',
  });

  test("matches the file with that URL, wherever the set has it, even with no $id", () => {
    const { targets, warnings } = resolveActionTargets({ target: '$.callerId', remove: true }, [schemes], { extends: URL });
    assert.deepEqual(targets, [schemes]);
    assert.deepEqual(warnings, []);
  });

  test('a framework file named by its old base/ path still matches, with a warning to use its URL', () => {
    const { targets, warnings } = resolveActionTargets(
      { target: '$.callerId', remove: true }, [schemes], { extends: 'base/components/security-schemes.yaml' });
    assert.deepEqual(targets, [schemes]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /base\/components\/security-schemes\.yaml names a framework file by its old path; name it by its URL, https:\/\/blueprint\.codeforamerica\.org\/core\/components\/security-schemes\.yaml/);
  });
});

describe('overlayTargetErrors — how an overlay names what it changes', () => {
  const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });
  const overlay = (fields, actions = [{ target: '$.paths', update: {} }]) => ({ overlay: '1.0.0', info: { title: 'Mine' }, ...fields, actions });

  test('extends and x-domain together is an error', () => {
    assert.match(overlayTargetErrors(overlay({ extends: 'a.yaml', 'x-domain': 'intake' }), [intake])[0],
      /Mine has both extends and x-domain\. Name one file with extends, or one context with x-domain\./);
  });

  test('an x-domain no document declares is an error', () => {
    assert.match(overlayTargetErrors(overlay({ 'x-domain': 'intkae' }), [intake])[0], /Mine has x-domain: intkae, which no document in the set declares\./);
  });

  for (const [key, value, says] of [
    ['file', 'a.yaml', /extends: URL on the overlay, or its context with x-domain: NAME/],
    ['files', ['a.yaml', 'b.yaml'], /an overlay that changes several files is several overlays/],
    ['target-api', 'sessions', /name the context with x-domain: NAME on the overlay/],
    ['target-version', 2, /name the context with x-domain: NAME on the overlay/],
  ]) {
    test(`an action's ${key} is an error saying what to write instead`, () => {
      const [error] = overlayTargetErrors(overlay({}, [{ target: '$.paths', [key]: value, update: {}, description: 'mine' }]), [intake]);
      assert.match(error, new RegExp(`Mine: an action has ${key}, which overlays no longer take`));
      assert.match(error, says);
    });
  }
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
      (error) => /An overlay can't be applied/.test(error.message)
        && /exists in 2 files/.test(error.message) && /does not exist in any file/.test(error.message));
  });

  test('an overlay naming what it changes the old way stops the build before any action applies', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });
    const overlay = { overlay: '1.0.0', info: { title: 'Old' }, actions: [{ target: '$.paths', file: 'domains/intake/intake-openapi.yaml', update: { '/new': {} } }] };
    assert.throws(() => applyOverlays([intake], [overlay]), /Old: an action has file, which overlays no longer take/);
  });
});

describe('resolveActionTargets — overlays in the set', () => {
  test('never targets an overlay, which has an info like the contracts it changes', () => {
    const intake = apiSpec('domains/intake/intake-openapi.yaml', { domain: 'intake' });
    const overlay = { overlay: '1.0.0', info: { title: 'Describe intake', version: '1', 'x-domain': 'intake' }, actions: [{ target: '$.info', update: { description: 'Described.' } }] };
    const inSet = doc(overlay, { relativePath: 'packages/@x/a/overlays/describe.yaml', type: 'overlay' });

    const { targets, errors } = resolveActionTargets(overlay.actions[0], [intake, inSet], overlay);

    assert.deepEqual(targets, [intake]);
    assert.deepEqual(errors, []);
  });
});
