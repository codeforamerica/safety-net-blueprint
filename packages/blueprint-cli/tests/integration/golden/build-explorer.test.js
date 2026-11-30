/**
 * Golden file test for blueprint-build-explorer CLI.
 *
 * Runs the full build-explorer pipeline against the harness and compares
 * every generated HTML file against committed golden output in the harness.
 * A failure here means a template or rendering change affected output —
 * rebuild the harness if intentional.
 *
 * Config inputs:   packages/blueprint-harness/explorer/
 * Build inputs: packages/blueprint-harness/generated/build/
 * Client inputs:   packages/blueprint-harness/generated/clients/
 * Golden outputs:  packages/blueprint-harness/generated/explorer/
 *
 * To regenerate golden outputs:
 *   node packages/blueprint-harness/scripts/regenerate.js
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { buildDir, explorerConfigDir, explorerDir } from '@codeforamerica/blueprint-harness/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dirname, '../../../scripts/build-explorer.js');

const tmpDir = mkdtempSync(join(tmpdir(), 'build-explorer-'));

describe('build-explorer', () => {
  after(() => { rmSync(tmpDir, { recursive: true, force: true }); });

  it('all output pages match harness reference', () => {
    execFileSync(process.execPath, [
      SCRIPT,
      `--spec=${buildDir}`,
      `--out=${tmpDir}`,
      `--config=${explorerConfigDir}`,
    ], { stdio: 'inherit' });

    function walkAndCompare(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          walkAndCompare(fullPath);
        } else if (entry.name.endsWith('.html')) {
          const rel = fullPath.slice(explorerDir.length + 1);
          const actual   = readFileSync(join(tmpDir, rel), 'utf8');
          const expected = readFileSync(fullPath, 'utf8');
          assert.strictEqual(actual, expected, `${rel} differs from harness reference`);
        }
      }
    }

    walkAndCompare(explorerDir);
  });
});
