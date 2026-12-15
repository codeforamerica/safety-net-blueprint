/**
 * Golden file test for generate-postman-collection CLI.
 *
 * Runs the script against the harness's Mock release and compares the output
 * against a committed golden file in the harness. A failure here means the
 * Postman collection structure changed — regenerate if intentional.
 *
 * Inputs:          packages/blueprint-harness/generated/released/dev-localhost/
 * Golden output:   the collection the CLI's release-phase generator made in that
 *                  release, generated/@codeforamerica/blueprint-cli/postman-collection.json,
 *                  so the command and the generator make the same one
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

import { releaseDir, postmanDir } from '@codeforamerica/blueprint-harness/paths.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(__dirname, '../../../scripts/generate-postman-collection.js');
// What runs the contracts takes a release: the harness build released for Mock.
const INPUTS = releaseDir;
const GOLDEN = join(postmanDir, 'postman-collection.json');
const projectRoot = join(__dirname, '../../..');

// Compared whole, _postman_id included: it comes from the set's name, so it's
// the same every run.
function normalize(json) {
  return JSON.stringify(JSON.parse(json), null, 2);
}

describe('generate-postman-collection golden', () => {
  let outDir;
  let outFile;

  before(() => {
    outDir = mkdtempSync(join(tmpdir(), 'snb-postman-golden-'));
    outFile = join(outDir, 'postman-collection.json');
    const result = spawnSync(
      process.execPath,
      [SCRIPT, `--spec=${INPUTS}`, `--out=${outFile}`],
      { cwd: projectRoot, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, `generate-postman-collection failed:\n${result.stderr}`);
  });

  after(() => {
    rmSync(outDir, { recursive: true, force: true });
  });

  it('postman-collection.json matches golden', () => {
    const actual = normalize(readFileSync(outFile, 'utf8'));
    const golden = normalize(readFileSync(GOLDEN, 'utf8'));
    assert.strictEqual(actual, golden,
      'postman-collection.json differs from golden — regenerate with generate-postman-collection.js against generated/build/ and update generated/postman/ if intentional');
  });
});
