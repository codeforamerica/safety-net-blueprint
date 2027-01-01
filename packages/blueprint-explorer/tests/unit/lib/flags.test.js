/**
 * The explorer scripts' flags: `--spec` only, not its former name `--resolved`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../../src/data-dictionaries/generate-field-inventory.mjs', import.meta.url));

test('a script refuses --resolved', () => {
  const { status, stderr } = spawnSync(process.execPath, [script, '--resolved=.', '--out=.'], { encoding: 'utf8' });
  assert.equal(status, 1);
  assert.match(stderr, /Unknown option '--resolved'/);
});
