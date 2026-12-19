/**
 * A set's settings come from its blueprint.yaml, and the build is run from it.
 * A folder is read as a set with none, so one that has a blueprint.yaml is
 * refused rather than built without it; a package's own fields aren't
 * settings; and an overlay still carrying the old config: block is refused,
 * with the lines to move.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const BUILD = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/build.js');
const build = (...args) => spawnSync(process.execPath, [BUILD, ...args], { encoding: 'utf8' });

describe('blueprint-build and a set\'s settings', () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'build-settings-'));
    mkdirSync(join(dir, 'domains/demo'), { recursive: true });
    writeFileSync(join(dir, 'domains/demo/demo-openapi.yaml'), 'openapi: 3.1.0\ninfo: { title: Demo, version: 1.0.0, x-domain: demo }\npaths: {}\n');
    writeFileSync(join(dir, 'domains/demo/demo-asyncapi.yaml'), [
      'asyncapi: 3.0.0',
      'info: { title: Demo events, version: 1.0.0, x-domain: demo }',
      'channels:',
      '  demo.widget.made: { address: demo.widget.made, messages: {} }',
      '',
    ].join('\n'));
    writeFileSync(join(dir, 'blueprint.yaml'), 'events: { source: "https://dss.example.gov/" }\n');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('built from the blueprint.yaml, its settings apply', () => {
    const out = join(dir, 'out');
    const { status, stderr } = build(`--spec=${join(dir, 'blueprint.yaml')}`, `--out=${out}`);
    assert.equal(status, 0, stderr);
    assert.match(readFileSync(join(out, '.blueprint/manifest.yaml'), 'utf8'), /source: https:\/\/dss\.example\.gov\//);
  });

  test('built from the folder, its blueprint.yaml would be left out, so the build is refused, saying how to run it', () => {
    const { status, stderr } = build(`--spec=${dir}`, `--out=${join(dir, 'out-folder')}`);
    assert.notEqual(status, 0);
    assert.match(stderr, /has a blueprint\.yaml, which a folder's build leaves out\. Build with --spec=.*blueprint\.yaml\./);
  });

  test("a package's own fields, such as its validators and settingsSchema, aren't settings, so a package builds itself", () => {
    const pkg = join(dir, 'pkg');
    mkdirSync(join(pkg, 'contracts'), { recursive: true });
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@x/pkg', files: ['blueprint.yaml', 'contracts/', 'check.mjs'] }));
    writeFileSync(join(pkg, 'check.mjs'), "process.stdout.write('[]');\n");
    writeFileSync(join(pkg, 'contracts/pkg-settings.yaml'), '$schema: https://json-schema.org/draft/2020-12/schema\n$id: https://example.org/pkg/pkg-settings.yaml\ntype: object\n');
    writeFileSync(join(pkg, 'blueprint.yaml'), 'sources: [contracts]\nurl: https://example.org/pkg/\nsettingsSchema: https://example.org/pkg/pkg-settings.yaml\nvalidators:\n  - command: [node, check.mjs]\n');
    const { status, stderr } = build(`--spec=${join(pkg, 'blueprint.yaml')}`, `--out=${join(pkg, 'build')}`);
    assert.equal(status, 0, stderr);
  });

  test("an overlay's config: block is refused, with the lines for blueprint.yaml", () => {
    const overlays = join(dir, 'overlays');
    mkdirSync(overlays, { recursive: true });
    writeFileSync(join(overlays, 'config.yaml'), "overlay: '1.0.0'\ninfo: { title: State config, version: 1.0.0 }\nconfig:\n  x-relationship: { style: expand }\n");
    const { status, stderr } = build(`--spec=${join(dir, 'blueprint.yaml')}`, `--overlay=${overlays}`, `--out=${join(dir, 'out-config')}`);
    rmSync(overlays, { recursive: true, force: true });
    assert.notEqual(status, 0);
    assert.match(stderr, /State config sets config, which the build no longer reads from overlays/);
    assert.match(stderr, /  relationships: \{style: expand\}/);
  });
});
