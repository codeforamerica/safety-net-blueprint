/**
 * The mock server runs a release with the routing the release carries, its
 * config/routing.yaml, as blueprint-release writes it, unless it's given
 * --routing; a release without one, or several contract sets, have none.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { releaseRouting } from '../../cli/server.js';
import { releasesDir } from '@codeforamerica/blueprint-harness/paths.js';

test("a release's own routing, when it carries one", () => {
  assert.equal(releaseRouting([join(releasesDir, 'dev-browser')]), join(releasesDir, 'dev-browser', 'config', 'routing.yaml'));
});

test('none, for a release that carries none', () => {
  assert.equal(releaseRouting([join(releasesDir, 'dev-localhost')]), null);
});

test('none, for several contract sets at once, which have no one release', () => {
  assert.equal(releaseRouting([join(releasesDir, 'dev-browser'), join(releasesDir, 'dev-localhost')]), null);
});
