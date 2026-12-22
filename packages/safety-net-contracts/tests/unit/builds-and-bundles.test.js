/**
 * The contracts build and bundle.
 *
 * A contract here can point to another of the set's files by the URL this
 * package's blueprint.yaml gives it, such as
 * https://blueprint.codeforamerica.org/safety-net/common/schemas/enums.yaml.
 * The build rewrites each such $ref into a relative path, as it does for the
 * framework's, so bundling reads the file instead of trying to download it.
 *
 * A state uses them as a contract package: it lists the package as a
 * dependency and builds its own set, and the build applies the package's own
 * overlays, such as the roles its state machines need, without the state
 * passing them.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(__dirname, '..', '..', 'src');
// The set, with its URL and settings, as the root build reads it.
const BLUEPRINT = resolve(__dirname, '..', '..', 'blueprint.yaml');
const BUILD = fileURLToPath(import.meta.resolve('@codeforamerica/blueprint-cli/scripts/build.js'));
const DEREFERENCE = fileURLToPath(import.meta.resolve('@codeforamerica/blueprint-cli/scripts/dereference.js'));
const OWN_URL = 'https://blueprint.codeforamerica.org/safety-net/';
const PACKAGE_DIR = resolve(__dirname, '..', '..');
const PACKAGE_NAME = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')).name;

function yamlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.yaml'))
    .map((entry) => join(entry.parentPath, entry.name));
}

for (const dereference of [false, true]) {
  test(`the contracts build${dereference ? ' and dereference' : ''}, with no $ref left to the set's own URL`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'safety-net-build-'));
    const built = join(dir, 'build');
    const out = dereference ? join(dir, 'dereferenced') : built;
    try {
      const run = spawnSync(process.execPath, [BUILD, `--spec=${BLUEPRINT}`, `--overlay=${join(SRC, 'overlays')}`, `--out=${built}`], { encoding: 'utf8' });
      assert.strictEqual(run.status, 0, run.stderr || run.stdout);
      if (dereference) {
        const copied = spawnSync(process.execPath, [DEREFERENCE, `--spec=${built}`, `--out=${out}`], { encoding: 'utf8' });
        assert.strictEqual(copied.status, 0, copied.stderr || copied.stdout);
      }

      const left = yamlFiles(out).filter((file) => readFileSync(file, 'utf8').match(/\$ref: "?https:\/\/blueprint\.codeforamerica\.org\/safety-net\//));
      assert.deepStrictEqual(left, [], `$refs to ${OWN_URL} left in the build`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('a state uses the contracts as a package, with only its own blueprint.yaml and no overlays of its own', () => {
  const state = mkdtempSync(join(tmpdir(), 'safety-net-state-'));
  try {
    // A made-up state's set, with the package installed as npm would.
    writeFileSync(join(state, 'package.json'), JSON.stringify({ name: 'made-up-state', private: true, dependencies: { [PACKAGE_NAME]: '*' } }));
    writeFileSync(join(state, 'blueprint.yaml'), 'sources: [src]\nevents:\n  source: https://dss.example.gov/\n');
    mkdirSync(join(state, 'src'));
    mkdirSync(join(state, 'node_modules/@codeforamerica'), { recursive: true });
    symlinkSync(PACKAGE_DIR, join(state, 'node_modules', PACKAGE_NAME), 'dir');

    const out = join(state, 'build');
    const run = spawnSync(process.execPath, [BUILD, `--spec=${join(state, 'blueprint.yaml')}`, `--out=${out}`], { encoding: 'utf8' });
    assert.strictEqual(run.status, 0, run.stderr || run.stdout);

    // The package's own overlay added its roles to the framework's RoleType.
    const enums = readFileSync(join(out, 'packages/@codeforamerica/blueprint-core/defs/enums.yaml'), 'utf8');
    assert.match(enums, /- supervisor/);
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});
