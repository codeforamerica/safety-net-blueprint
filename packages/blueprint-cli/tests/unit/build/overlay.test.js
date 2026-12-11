/**
 * Unit tests for the CLI's resolve script.
 *
 * Only what remains the CLI's own concern after the pipeline moved into
 * blueprint-core: finding overlay files on disk, reading an env file, and
 * rewriting canonical blueprint URIs to relative paths at write time.
 *
 * Overlay targeting, environment filtering, variable substitution, enum
 * injection, event prefixing and ref alignment are tested in
 * blueprint-core/tests/unit/resolve/ and .../generate/ against the passes
 * themselves.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';
import yaml from 'js-yaml';
import {
  discoverOverlayFiles,
  rewriteUrlRefs,
} from '../../../scripts/build.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function createTmpDir() {
  const dir = join(tmpdir(), `resolve-overlay-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writeYaml(dir, filename, content) {
  const filePath = join(dir, filename);
  mkdirSync(join(filePath, '..'), { recursive: true });
  writeFileSync(filePath, yaml.dump(content));
  return filePath;
}

test('resolve-overlay tests', async (t) => {
test('resolve-overlay tests', async (t) => {

  // ===========================================================================
  // discoverOverlayFiles
  // ===========================================================================

  await t.test('discoverOverlayFiles - finds overlay files with overlay: 1.0.0', () => {
    const dir = createTmpDir();
    try {
      writeYaml(dir, 'first.yaml', { overlay: '1.0.0', actions: [] });
      writeYaml(dir, 'second.yaml', { overlay: '1.0.0', actions: [] });

      const found = discoverOverlayFiles(dir);
      assert.strictEqual(found.length, 2);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  await t.test('discoverOverlayFiles - skips non-overlay yaml files', () => {
    const dir = createTmpDir();
    try {
      writeYaml(dir, 'overlay.yaml', { overlay: '1.0.0', actions: [] });
      writeYaml(dir, 'not-overlay.yaml', { openapi: '3.1.0', info: { title: 'Test' } });

      const found = discoverOverlayFiles(dir);
      assert.strictEqual(found.length, 1);
      assert.ok(found[0].endsWith('overlay.yaml'));
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  await t.test('discoverOverlayFiles - discovers nested overlay files', () => {
    const dir = createTmpDir();
    try {
      writeYaml(dir, 'top.yaml', { overlay: '1.0.0', actions: [] });
      writeYaml(dir, 'sub/nested.yaml', { overlay: '1.0.0', actions: [] });

      const found = discoverOverlayFiles(dir);
      assert.strictEqual(found.length, 2);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  await t.test('discoverOverlayFiles - returns empty for non-existent dir', () => {
    const found = discoverOverlayFiles('/tmp/does-not-exist-' + Date.now());
    assert.strictEqual(found.length, 0);
  });

  });

  // ===========================================================================
  // rewriteUrlRefs
  // ===========================================================================

  // Each file's URL → where the build writes it, as build.js makes it from the
  // documents' URLs.
  const BASE = 'https://blueprint.codeforamerica.org/base/';
  const files = new Map([
    ...['components/parameters.yaml', 'components/responses.yaml', 'schemas/enums.yaml']
      .map((path) => [BASE + path, `base/${path}`]),
    ['https://example.org/permits/schemas/fees.yaml', 'schemas/fees.yaml'],
  ]);

  await t.test('rewriteUrlRefs - rewrites canonical URI ref in root-level spec', () => {
    const spec = {
      paths: {
        '/items': {
          get: {
            parameters: [{ $ref: 'https://blueprint.codeforamerica.org/base/components/parameters.yaml#/LimitParam' }]
          }
        }
      }
    };
    const result = rewriteUrlRefs(spec, 'items-openapi.yaml', files);
    const ref = result.paths['/items'].get.parameters[0].$ref;
    assert.strictEqual(ref, 'base/components/parameters.yaml#/LimitParam');
  });

  await t.test('rewriteUrlRefs - rewrites canonical URI ref in nested spec', () => {
    const spec = {
      paths: {
        '/items': {
          get: {
            parameters: [{ $ref: 'https://blueprint.codeforamerica.org/base/components/parameters.yaml#/LimitParam' }]
          }
        }
      }
    };
    const result = rewriteUrlRefs(spec, 'domains/test/test-openapi.yaml', files);
    const ref = result.paths['/items'].get.parameters[0].$ref;
    assert.strictEqual(ref, '../../base/components/parameters.yaml#/LimitParam');
  });

  await t.test('rewriteUrlRefs - preserves fragment', () => {
    const spec = { $ref: 'https://blueprint.codeforamerica.org/base/schemas/enums.yaml#/$defs/RoleType' };
    const result = rewriteUrlRefs(spec, 'foo-openapi.yaml', files);
    assert.strictEqual(result.$ref, 'base/schemas/enums.yaml#/$defs/RoleType');
  });

  await t.test('rewriteUrlRefs - handles ref without fragment', () => {
    const spec = { $ref: 'https://blueprint.codeforamerica.org/base/components/responses.yaml' };
    const result = rewriteUrlRefs(spec, 'foo-openapi.yaml', files);
    assert.strictEqual(result.$ref, 'base/components/responses.yaml');
  });

  await t.test('rewriteUrlRefs - leaves non-blueprint refs unchanged', () => {
    const spec = {
      $ref: './components/responses.yaml#/BadRequest',
      other: { $ref: '#/components/schemas/Foo' }
    };
    const result = rewriteUrlRefs(spec, 'foo-openapi.yaml', files);
    assert.strictEqual(result.$ref, './components/responses.yaml#/BadRequest');
    assert.strictEqual(result.other.$ref, '#/components/schemas/Foo');
  });

  await t.test("rewriteUrlRefs - rewrites a URL from the set's own package, not only the framework's", () => {
    const spec = { $ref: 'https://example.org/permits/schemas/fees.yaml#/$defs/Fee' };
    const result = rewriteUrlRefs(spec, 'domains/permits/permits-openapi.yaml', files);
    assert.strictEqual(result.$ref, '../../schemas/fees.yaml#/$defs/Fee');
  });

  await t.test('rewriteUrlRefs - leaves a URL naming no file in the build unchanged', () => {
    const spec = { $ref: 'https://blueprint.codeforamerica.org/schemas/state-machine-schema.yaml' };
    const result = rewriteUrlRefs(spec, 'foo-openapi.yaml', files);
    assert.strictEqual(result.$ref, 'https://blueprint.codeforamerica.org/schemas/state-machine-schema.yaml');
  });

  await t.test('rewriteUrlRefs - rewrites multiple refs in one spec', () => {
    const spec = {
      a: { $ref: 'https://blueprint.codeforamerica.org/base/components/parameters.yaml#/SortParam' },
      b: { $ref: 'https://blueprint.codeforamerica.org/base/schemas/enums.yaml#/$defs/Status' }
    };
    const result = rewriteUrlRefs(spec, 'foo-openapi.yaml', files);
    assert.strictEqual(result.a.$ref, 'base/components/parameters.yaml#/SortParam');
    assert.strictEqual(result.b.$ref, 'base/schemas/enums.yaml#/$defs/Status');
  });

  // ===========================================================================
  // Canonical URI end-to-end (build pipeline)
  // ===========================================================================


  await t.test("resolve rewrites canonical blueprint URIs and writes the framework's contracts to output", async () => {
    const { spawnSync } = await import('child_process');
    const { existsSync } = await import('fs');

    const dir = createTmpDir();
    try {
      // Spec using canonical blueprint URI ref
      writeYaml(join(dir, 'spec'), 'items-openapi.yaml', {
        openapi: '3.1.0',
        info: { title: 'Items', version: '1.0.0', 'x-domain': 'items' },
        paths: {
          '/items': {
            get: {
              operationId: 'listItems',
              parameters: [{ $ref: 'https://blueprint.codeforamerica.org/base/components/parameters.yaml#/LimitParam' }],
              responses: { '200': { description: 'ok' } }
            }
          }
        }
      });

      // Minimal overlay (no x-base needed)
      writeYaml(join(dir, 'overlay'), 'config.yaml', {
        overlay: '1.0.0',
        info: { title: 'Test config', version: '1.0.0' },
        actions: []
      });

      const outDir = join(dir, 'out');
      const resolveScript = join(__dirname, '../../..', 'scripts', 'build.js');

      const result = spawnSync(
        process.execPath,
        [resolveScript, `--spec=${join(dir, 'spec')}`, `--overlay=${join(dir, 'overlay')}`, `--out=${outDir}`],
        { encoding: 'utf8' }
      );

      assert.strictEqual(result.status, 0, `resolve failed:\n${result.stderr}`);

      // The framework's contracts are written as a package's are
      assert.ok(
        existsSync(join(outDir, 'packages/@codeforamerica/blueprint-core/components/parameters.yaml')),
        "the framework's contracts should be written to out/packages/@codeforamerica/blueprint-core/"
      );

      // The spec in out/ should have the canonical URI rewritten to a real relative path
      const outSpec = yaml.load(readFileSync(join(outDir, 'items-openapi.yaml'), 'utf8'));
      const ref = outSpec.paths['/items'].get.parameters[0].$ref;
      assert.strictEqual(ref, 'packages/@codeforamerica/blueprint-core/components/parameters.yaml#/LimitParam');
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

});
