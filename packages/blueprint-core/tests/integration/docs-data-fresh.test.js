/**
 * A Doc's `refs` and `model` are data, worked out from its content when the
 * Doc is made, so every pass that changes content has to make the Doc again
 * with `load({ ...doc, content })` rather than copy the old one with
 * `{ ...doc, content }`, which would carry the old data. Nothing else enforces that, so this builds
 * and releases the harness, which exercises every pass, and checks that every
 * Doc's data is what its content gives.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blueprintFile, environmentsDir } from '@codeforamerica/blueprint-harness/paths.js';
import { discover, load, build } from '../../src/index.js';
import { release } from '../../src/browser.js';
import { toDoc } from '../../src/doc.js';

/** Each Doc whose refs or model aren't what its content gives, by path. */
function stale(docs) {
  return docs
    .filter((doc) => {
      const fresh = toDoc(doc);
      try {
        assert.deepEqual(doc.refs, fresh.refs);
        assert.deepEqual(doc.model, fresh.model);
        return false;
      } catch {
        return true;
      }
    })
    .map((doc) => doc.relativePath ?? doc.path);
}

test("after the build and the release, every Doc's refs and model are what its content gives", () => {
  const built = build(discover(blueprintFile).map(load));
  assert.deepEqual(stale(built.docs), [], 'stale after the build');
  const envFile = readFileSync(join(environmentsDir, 'dev-localhost.env'), 'utf8');
  const released = release(built.docs, { envFile });
  assert.deepEqual(stale(released.docs), [], 'stale after the release');
});
