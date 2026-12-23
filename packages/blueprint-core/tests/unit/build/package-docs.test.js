/**
 * Each package's docs/ folder comes with the build, at its package's place.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { packageDocs } from '../../../src/build/package-docs.js';

test("a package's docs go under its folder in the build, the set's at the root, an image as base64", () => {
  const dir = mkdtempSync(join(tmpdir(), 'package-docs-'));
  try {
    const permits = join(dir, 'permits');
    mkdirSync(join(permits, 'docs', 'images'), { recursive: true });
    writeFileSync(join(permits, 'docs', 'permits-architecture.md'), '# Permits\n');
    writeFileSync(join(permits, 'docs', 'images', 'flow.png'), Buffer.from([0x89, 0x50]));
    mkdirSync(join(dir, 'set', 'docs'), { recursive: true });
    writeFileSync(join(dir, 'set', 'docs', 'getting-started.md'), '# Start\n');
    mkdirSync(join(dir, 'nodocs'));

    const files = packageDocs([
      { type: 'package', package: '@example/permits', path: join(permits, 'blueprint.yaml'), relativePath: 'packages/@example/permits/blueprint.yaml' },
      { type: 'package', package: 'set', path: join(dir, 'set', 'blueprint.yaml'), relativePath: 'blueprint.yaml' },
      { type: 'package', package: '@example/none', path: join(dir, 'nodocs', 'blueprint.yaml'), relativePath: 'packages/@example/none/blueprint.yaml' },
      { type: 'openapi', path: join(permits, 'permits-openapi.yaml'), relativePath: 'packages/@example/permits/permits-openapi.yaml' },
    ]);

    assert.deepEqual(files.map((file) => file.path).sort(), [
      'docs/getting-started.md',
      'packages/@example/permits/docs/images/flow.png',
      'packages/@example/permits/docs/permits-architecture.md',
    ]);
    const page = files.find((file) => file.path.endsWith('permits-architecture.md'));
    assert.deepEqual(page, { package: '@example/permits', path: 'packages/@example/permits/docs/permits-architecture.md', content: '# Permits\n' });
    const image = files.find((file) => file.path.endsWith('.png'));
    assert.equal(image.encoding, 'base64');
    assert.equal(image.content, Buffer.from([0x89, 0x50]).toString('base64'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
