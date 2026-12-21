/**
 * Golden file tests for TypeScript client generation.
 *
 * Generates TypeScript clients from the harness's Mock release and compares
 * them against committed golden output files in the harness.
 *
 * Inputs:           packages/blueprint-harness/generated/released/dev-localhost/
 * Golden outputs:   packages/blueprint-harness/generated/clients/, by default
 *                   packages/blueprint-harness/generated/fetch-clients/, with fetch
 *
 * To regenerate golden outputs:
 *   node packages/blueprint-harness/scripts/regenerate.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { releaseDir, clientsDir, fetchClientsDir } from '@codeforamerica/blueprint-harness/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clientScript = join(__dirname, '../../../scripts/generate-ts-clients.js');
const projectRoot = join(__dirname, '../../..');

const GOLDEN_FILES = [
  'eligibility/sdk.gen.ts',
  'eligibility/types.gen.ts',
  'eligibility/zod.gen.ts',
  'eligibility/index.ts',
  'eligibility/annotations.ts',
  'eligibility/rules.ts',
  'eligibility/rules-types.gen.ts',
  'intake/sdk.gen.ts',
  'intake/types.gen.ts',
  'intake/zod.gen.ts',
  'intake/index.ts',
  'intake/annotations.ts',
];

// The clients as the generator makes them by default, and sending with fetch,
// as a page bundles them.
const FLAVORS = [
  { name: 'default', golden: clientsDir, args: [] },
  { name: 'fetch', golden: fetchClientsDir, args: ['--http-client=fetch'] },
];

for (const { name, golden, args } of FLAVORS) {
  describe(`generate-clients golden, ${name}`, () => {
    let outDir;

    before(() => {
      outDir = mkdtempSync(join(tmpdir(), 'snb-clients-golden-'));
      const genResult = spawnSync(process.execPath, [
        clientScript,
        `--spec=${releaseDir}`,
        `--out=${outDir}`,
        ...args,
      ], { cwd: projectRoot, encoding: 'utf8' });
      assert.equal(genResult.status, 0, `Client generation failed:\n${genResult.stderr}`);
    });

    after(() => {
      rmSync(outDir, { recursive: true, force: true });
    });

    for (const file of GOLDEN_FILES) {
      it(`${file} matches golden`, () => {
        const actual = readFileSync(join(outDir, file), 'utf8');
        const goldenContent = readFileSync(join(golden, file), 'utf8');
        assert.strictEqual(actual, goldenContent,
          `${file} differs from golden — regenerate with blueprint-harness/scripts/regenerate.js if intentional`);
      });
    }
  });
}
