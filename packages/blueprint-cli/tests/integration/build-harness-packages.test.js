/**
 * Each contract package the harness uses builds on its own: a set with no
 * contracts of its own that depends on just that package, as someone using
 * only that context would build it. A package carries what its contracts need
 * from the framework, such as the roles its guards name, rather than leaving
 * it to the harness.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = join(__dirname, '../../scripts/build.js');

/** Where Node finds a package from a folder: the folder holding its package.json. */
const folderOf = (name, from) => dirname(createRequire(join(from, 'x.js')).resolve(`${name}/package.json`));

const harness = folderOf('@codeforamerica/blueprint-harness', __dirname);
const { dependencies } = JSON.parse(readFileSync(join(harness, 'package.json'), 'utf8'));
const packages = Object.keys(dependencies).filter((name) => existsSync(join(folderOf(name, harness), 'blueprint.yaml')));

// Intake calls Suggestion operations, which only a set naming the suggestions
// capability has until Suggestions is a package intake depends on.
const NOT_YET = { '@codeforamerica/blueprint-harness-intake': 'needs Suggestions as a package it depends on' };

describe('each harness package builds on its own', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'harness-packages-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  for (const name of packages) {
    test(name, { todo: NOT_YET[name] }, () => {
      const set = join(dir, name.split('/').pop());
      mkdirSync(join(set, 'node_modules/@codeforamerica'), { recursive: true });
      symlinkSync(folderOf(name, harness), join(set, 'node_modules', name));
      writeFileSync(join(set, 'package.json'), JSON.stringify({ name: 'uses-one', private: true, dependencies: { [name]: '*' } }));
      writeFileSync(join(set, 'blueprint.yaml'), 'sources: []\n');

      const { status, stdout, stderr } = spawnSync(process.execPath, [BUILD, `--spec=${join(set, 'blueprint.yaml')}`, `--out=${join(set, 'build')}`], { encoding: 'utf8' });
      assert.equal(status, 0, stdout + stderr);
    });
  }
});
