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

test('--seed loads its mock data alongside a contracts artifact', async () => {
  const { discover, load } = await import('@codeforamerica/blueprint-core');
  const specs = mkdtempSync(join(tmpdir(), 'setup-specs-'));
  const seeds = mkdtempSync(join(tmpdir(), 'setup-seed-'));
  try {
    writeFileSync(join(specs, 'demo-openapi.yaml'), yaml.dump({
      openapi: '3.1.0',
      info: { title: 'Demo', version: '1.0.0', 'x-domain': 'demo' },
      servers: [{ url: 'http://localhost:1080/demo' }],
      paths: {
        '/widgets': {
          get: {
            operationId: 'listWidgets',
            responses: { 200: { description: 'ok', content: { 'application/json': {
              schema: { $ref: '#/components/schemas/WidgetList' } } } } },
          },
        },
      },
      components: { schemas: {
        Widget: { type: 'object', properties: { id: { type: 'string' } } },
        WidgetList: { type: 'object', properties: { items: { type: 'array', items: { $ref: '#/components/schemas/Widget' } } } },
      } },
    }));
    writeFileSync(join(seeds, 'demo-mock-data.yaml'), yaml.dump({ domain: 'demo', WidgetExample1: { id: 'e1' } }));

    // The documents an artifact carries: already loaded, with no directory.
    // Only the API's own, since core's as written aren't built.
    const docs = discover(specs).map(load).filter((doc) => !doc.relativePath.startsWith('packages/'));
    const store = createMemoryStore();
    await performSetup({ docs, manifest: { packages: [] }, seedDir: seeds, verbose: false, store });

    assert.ok(store.findById('demo/widgets', 'e1'), 'the --seed record is seeded');
  } finally {
    rmSync(specs, { recursive: true, force: true });
    rmSync(seeds, { recursive: true, force: true });
  }
});
