/**
 * Golden file test for blueprint-release.
 *
 * Releases the harness's committed build for dev-localhost, from its folder,
 * and compares every file against the committed release, which the other
 * golden tests and the mock server's tests read.
 *
 * Inputs:         packages/blueprint-harness/generated/build/
 * Golden outputs: packages/blueprint-harness/generated/release/dev-localhost/
 *
 * To regenerate golden outputs:
 *   node packages/blueprint-harness/scripts/regenerate.js
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { buildDir, environmentsDir, releaseDir } from '@codeforamerica/blueprint-harness/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dirname, '../../../scripts/release.js');

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
  .sort();

describe('release golden', () => {
  let outDir;

  before(() => {
    const out = mkdtempSync(join(tmpdir(), 'snb-release-golden-'));
    outDir = join(out, 'dev-localhost');
    const result = spawnSync(process.execPath, [SCRIPT, `--spec=${buildDir}`, `--out=${out}`, `--environment=${join(environmentsDir, 'dev-localhost')}`], { encoding: 'utf8' });
    assert.equal(result.status, 0, `release failed:\n${result.stderr}`);
  });

  after(() => {
    rmSync(dirname(outDir), { recursive: true, force: true });
  });

  it('writes the files the committed release has', () => {
    assert.deepStrictEqual(files(outDir), files(releaseDir));
  });

  it('writes each file as the committed release has it', () => {
    for (const file of files(releaseDir)) {
      assert.strictEqual(readFileSync(join(outDir, file), 'utf8'), readFileSync(join(releaseDir, file), 'utf8'),
        `${file} differs from golden — regenerate with blueprint-harness/scripts/regenerate.js if intentional`);
    }
  });
});
