/**
 * blueprint-export-schemas writes a domain's schemas to its folder, from every
 * one of the domain's files. A schema name means one thing in its domain: one
 * two files declare alike is written once, and one they declare differently
 * is an error naming both, not the second written over the first.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/export-schemas.js');

const api = (title, schemas) => yaml.dump({
  openapi: '3.1.0',
  info: { title, version: '1.0.0', 'x-domain': 'intake' },
  paths: {},
  components: { schemas },
});

function exportSet(files) {
  const dir = mkdtempSync(join(tmpdir(), 'export-schemas-'));
  mkdirSync(join(dir, 'specs'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, 'specs', name), content);
  const result = spawnSync(process.execPath, [SCRIPT, `--spec=${join(dir, 'specs')}`, `--out=${join(dir, 'out')}`], { encoding: 'utf8' });
  return { dir, ...result };
}

const Money = { type: 'object', properties: { amount: { type: 'number' } } };

test('a schema two of a domain\'s files declare alike is written once, with each file\'s own', () => {
  const { dir, status, stderr } = exportSet({
    'intake-openapi.yaml': api('Intake', { Application: { type: 'object', properties: { id: { type: 'string' } } }, Money }),
    'intake-rules-openapi.yaml': api('Intake rules', { FlagsRequest: { type: 'object' }, Money }),
  });
  try {
    assert.equal(status, 0, stderr);
    assert.deepEqual(readdirSync(join(dir, 'out', 'intake')).sort(), ['Application.json', 'FlagsRequest.json', 'Money.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a schema two of a domain\'s files declare differently is an error naming both', () => {
  const { dir, status, stderr } = exportSet({
    'intake-openapi.yaml': api('Intake', { Money }),
    'intake-rules-openapi.yaml': api('Intake rules', { Money: { type: 'string' } }),
  });
  try {
    assert.equal(status, 1);
    assert.match(stderr, /intake declares the schema Money differently in .*intake-openapi\.yaml and .*intake-rules-openapi\.yaml\. A schema name means one thing in its domain\./);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
