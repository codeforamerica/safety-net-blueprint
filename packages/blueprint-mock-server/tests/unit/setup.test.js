/**
 * Unit tests for performSetup's boot checks.
 *
 * A failed check stops the server from booting, so its message is all a
 * person has to go on.
 *
 * The mock runs a release. The contracts in it were checked by core's
 * validate when they were built and released, so the mock doesn't check them
 * again; a folder of contracts as written, never built, is refused.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { performSetup } from '../../src/setup.js';
import { createMemoryStore } from '../../src/stores/memory-store.js';

test('a folder that was never built and released is refused, saying what to do', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'setup-'));
  try {
    writeFileSync(join(dir, 'intake-openapi.yaml'), yaml.dump({
      openapi: '3.1.0',
      info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
      paths: {},
    }));

    await assert.rejects(
      performSetup({ specsDir: dir, verbose: false, store: createMemoryStore() }),
      /isn't a release: it has no \.blueprint\/manifest\.yaml\. Build the contracts with blueprint-build, release the build with blueprint-release, and start the mock on the release\./,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
