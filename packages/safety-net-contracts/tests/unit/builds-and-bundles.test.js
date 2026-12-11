/**
 * The contracts build and bundle.
 *
 * A contract here can point to another of the set's files by the URL this
 * package's blueprint.yaml gives it, such as
 * https://blueprint.codeforamerica.org/safety-net/common/schemas/enums.yaml.
 * The build rewrites each such $ref into a relative path, as it does for the
 * framework's, so bundling reads the file instead of trying to download it.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(__dirname, '..', '..', 'src');
// The set, with its URL and settings, as the root build reads it.
const BLUEPRINT = resolve(__dirname, '..', '..', 'blueprint.yaml');
const BUILD = fileURLToPath(import.meta.resolve('@codeforamerica/blueprint-cli/scripts/build.js'));
const OWN_URL = 'https://blueprint.codeforamerica.org/safety-net/';

function yamlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.yaml'))
    .map((entry) => join(entry.parentPath, entry.name));
}

for (const bundle of [false, true]) {
  test(`the contracts build${bundle ? ' and bundle' : ''}, with no $ref left to the set's own URL`, () => {
    const out = mkdtempSync(join(tmpdir(), 'safety-net-build-'));
    try {
      const args = [BUILD, `--spec=${BLUEPRINT}`, `--overlay=${join(SRC, 'overlays')}`, `--out=${out}`];
      if (bundle) args.push('--bundle');
      const run = spawnSync(process.execPath, args, { encoding: 'utf8' });
      assert.strictEqual(run.status, 0, run.stderr || run.stdout);

      const left = yamlFiles(out).filter((file) => readFileSync(file, 'utf8').match(/\$ref: "?https:\/\/blueprint\.codeforamerica\.org\/safety-net\//));
      assert.deepStrictEqual(left, [], `$refs to ${OWN_URL} left in the build`);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
}
