/**
 * Generic CLI behavior tests for all blueprint-cli scripts.
 *
 * Tests behaviors that every script should exhibit regardless of domain:
 * - Exits 1 when required args are missing
 * - Exits 1 when an unknown flag is passed
 *
 * For script-specific behavior and output correctness, see the golden and
 * integration tests in each script's subdirectory.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPTS = join(__dirname, '../../scripts');

function run(script, ...args) {
  return spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { encoding: 'utf8' });
}

const SCRIPTS_REQUIRING_ARGS = [
  'build.js',
  'evaluate.js',
  'export-schemas.js',
  'generate-ts-clients.js',
  'generate-postman-collection.js',
  'scaffold.js',
];

const ALL_SCRIPTS = [
  ...SCRIPTS_REQUIRING_ARGS,
  'generate-rpc-overlay.js',
];

describe('cli behavior — missing required args', () => {
  for (const script of SCRIPTS_REQUIRING_ARGS) {
    it(`${script} exits 1 with no args`, () => {
      const { status } = run(script);
      assert.equal(status, 1, `${script} should exit 1 when required args are missing`);
    });
  }
});

describe('cli behavior — a contract file that is not valid YAML', () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'cli-unparseable-'));
    writeFileSync(join(dir, 'intake-state-machine.yaml'), 'domain: intake\nmachine:\n  states: [open\n  initialState: open\n');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const invocations = [
    ['validate.js', () => [`--spec=${dir}`]],
    ['build.js', () => [`--spec=${dir}`, `--out=${join(dir, 'out')}`]],
    ['generate-postman-collection.js', () => [`--spec=${dir}`, `--out=${join(dir, 'postman')}`]],
  ];

  for (const [script, args] of invocations) {
    it(`${script} exits 1 naming the file, without a stack trace`, () => {
      const { status, stderr } = run(script, ...args());
      assert.equal(status, 1);
      assert.match(stderr, /intake-state-machine\.yaml is not valid YAML: .+ \(line \d+, column \d+\)/);
      assert.doesNotMatch(stderr, /^\s+at /m);
    });
  }
});

describe('cli behavior — unknown flags', () => {
  for (const script of ALL_SCRIPTS) {
    it(`${script} exits 1 with an unknown flag`, () => {
      const { status } = run(script, '--unknown-flag-xyz');
      assert.equal(status, 1, `${script} should exit 1 for unknown flags`);
    });
  }
});

describe('cli behavior — removed flags', () => {
  it('validate.js refuses --resolved, the former name of --spec', () => {
    const { status, stderr } = run('validate.js', '--resolved=.');
    assert.equal(status, 1);
    assert.match(stderr, /Unknown option '--resolved'/);
  });
});
