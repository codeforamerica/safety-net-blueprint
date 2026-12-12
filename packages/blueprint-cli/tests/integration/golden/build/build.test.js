/**
 * Golden file tests for blueprint-build CLI — standard resolution.
 *
 * Runs resolve against the shared harness contracts and compares the
 * build output YAML against committed golden files in the harness.
 *
 * Shared inputs:  packages/blueprint-harness/contracts/
 * Golden outputs: packages/blueprint-harness/generated/build/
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

import { blueprintFile, contractOverlaysDir, buildDir } from '@codeforamerica/blueprint-harness/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dirname, '../../../../scripts/build.js');
const GOLDENS = buildDir;
const projectRoot = join(__dirname, '../../../..');

const GOLDEN_FILES = [
  'packages/@codeforamerica/blueprint-harness-intake/intake-openapi.yaml',
  'domains/eligibility/eligibility-openapi.yaml',
  'packages/@codeforamerica/blueprint-harness-intake/intake-state-machine.yaml',
  'packages/@codeforamerica/blueprint-core/schemas/enums.yaml',
];

describe('build golden', () => {
  let outDir;

  before(() => {
    outDir = mkdtempSync(join(tmpdir(), 'snb-build-golden-'));
    const result = spawnSync(
      process.execPath,
      [
        SCRIPT,
        `--spec=${blueprintFile}`,
        `--overlay=${contractOverlaysDir}`,
        `--out=${outDir}`,
      ],
      { cwd: projectRoot, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, `build failed:\n${result.stderr}`);
  });

  after(() => {
    rmSync(outDir, { recursive: true, force: true });
  });

  for (const file of GOLDEN_FILES) {
    it(`${file} matches golden`, () => {
      const actual = readFileSync(join(outDir, file), 'utf8');
      const golden = readFileSync(join(GOLDENS, file), 'utf8');
      assert.strictEqual(actual, golden,
        `${file} differs from golden — regenerate with blueprint-harness/scripts/regenerate.js if intentional`);
    });
  }
});
