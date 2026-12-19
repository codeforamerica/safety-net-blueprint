/**
 * Each contract package the harness uses builds on its own: a set with no
 * contracts of its own that depends on just that package, as someone using
 * only that context would build it. A package carries what its contracts need
 * from the framework, such as the roles its guards name, rather than leaving
 * it to the harness.
 *
 * Decision support is a library: what a suggestion is about is the kinds of
 * record whoever uses it adds, so alone it fails, saying so.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = join(__dirname, '../../scripts/build.js');

/** Where Node finds a package from a folder: the folder holding its package.json. */
const folderOf = (name, from) => dirname(createRequire(join(from, 'x.js')).resolve(`${name}/package.json`));

const harness = folderOf('@codeforamerica/blueprint-harness', __dirname);
const { dependencies } = JSON.parse(readFileSync(join(harness, 'package.json'), 'utf8'));
const packages = Object.keys(dependencies).filter((name) => existsSync(join(folderOf(name, harness), 'blueprint.yaml')));

/** The error a package fails with alone, when it needs whoever uses it to finish it. */
const FAILS_ALONE = {
  '@codeforamerica/blueprint-decision-support': /polymorphic-type-no-values .*subjectType, the type of subjectId, has no values/,
};

/**
 * A set of no contracts of its own that uses one harness package, in its own
 * folder under dir, built with the overlays in its overlays/ folder, if any.
 */
function usingOne(dir, name, overlays = {}) {
  const set = join(dir, name.split('/').pop());
  mkdirSync(join(set, 'node_modules/@codeforamerica'), { recursive: true });
  symlinkSync(folderOf(name, harness), join(set, 'node_modules', name));
  writeFileSync(join(set, 'package.json'), JSON.stringify({ name: 'uses-one', private: true, dependencies: { [name]: '*' } }));
  writeFileSync(join(set, 'blueprint.yaml'), 'sources: []\n');
  const args = [BUILD, `--spec=${join(set, 'blueprint.yaml')}`, `--out=${join(set, 'build')}`];
  if (Object.keys(overlays).length) {
    mkdirSync(join(set, 'overlays'));
    for (const [file, overlay] of Object.entries(overlays)) writeFileSync(join(set, 'overlays', file), yaml.dump(overlay));
    args.push(`--overlay=${join(set, 'overlays')}`);
  }
  return { out: join(set, 'build'), ...spawnSync(process.execPath, args, { encoding: 'utf8' }) };
}

describe('each harness package builds on its own', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'harness-packages-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  for (const name of packages) {
    test(name, () => {
      const { status, stdout, stderr } = usingOne(dir, name);
      if (FAILS_ALONE[name]) {
        assert.equal(status, 1, stdout + stderr);
        assert.match(stdout, FAILS_ALONE[name]);
      } else {
        assert.equal(status, 0, stdout + stderr);
      }
    });
  }
});

describe('a set changes a package\'s contracts by overlay', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'harness-overlays-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('it narrows who may accept a suggestion, and changes how long one waits', () => {
    // Intake brings decision support, and says what its suggestions are about.
    const { out, status, stdout, stderr } = usingOne(dir, '@codeforamerica/blueprint-harness-intake', {
      'suggestions.yaml': {
        overlay: '1.0.0',
        info: { title: 'Suggestions', version: '1.0.0' },
        'x-domain': 'decision-support',
        actions: [
          {
            target: "$.machines[?(@.object == 'Suggestion')].actions[?(@.id == 'accept')].guards[0]",
            update: { actors: ['admin'], conditions: ['callOnlyForAnOperation', 'sameOperation'] },
          },
          {
            target: "$.machines[?(@.object == 'Suggestion')].on[?(@.type == 'decision-support.suggestion.created')].steps[0].then[0].set",
            update: { field: 'expiresAt', value: '$now+P3D' },
          },
        ],
      },
    });
    assert.equal(status, 0, stdout + stderr);
    const resolved = readFileSync(join(out, 'packages/@codeforamerica/blueprint-decision-support/decision-support-suggestions-state-machine.yaml'), 'utf8');
    const [machine] = yaml.load(resolved).machines;
    assert.deepEqual(machine.actions.find((action) => action.id === 'accept').guards[0].actors, ['admin']);
    const created = machine.on.find((entry) => entry.type.endsWith('decision-support.suggestion.created'));
    assert.equal(created.steps[0].then[0].set.value, '$now+P3D');
  });
});
