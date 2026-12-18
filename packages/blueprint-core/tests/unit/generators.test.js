/**
 * A package's generators (blueprint.yaml, generators): commands that read the
 * set as JSON on stdin, what a validator reads and the set's settings for
 * their package, and write the files
 * they add as JSON on stdout. In build:load, build:overlay and build:core
 * what they add joins the set, contracts and overlays, at the point each is
 * named for. `build` runs the build:validate phase's at its end, once the set
 * it built passes validation, and returns their files, each package's under
 * dist/PACKAGE-NAME/, since they're for people and tools; a phase no function runs yet is refused by the
 * build; and anything wrong with a generator throws, naming its package and
 * command.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build, release } from '../../src/index.js';
import { toDoc } from '../../src/doc.js';

/** A generator script: reads the Input from stdin, and prints what `body` returns. */
const script = (body) => `
let text = '';
for await (const chunk of process.stdin) text += chunk;
const input = JSON.parse(text);
const { docs, extracts } = input;
process.stdout.write(JSON.stringify(await (async () => { ${body} })()));
`;

/** Writes one file saying how many documents the set has. */
const COUNTS = script("return [{ path: 'count.json', content: JSON.stringify({ documents: docs.length }) }];");

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'package-generators-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A package folder with a package.json and the given files; returns its blueprint.yaml as a document. */
function writePackage(name, files, generators, url) {
  const dir = join(root, name.replace('/', '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), source);
  }
  return toDoc({
    path: join(dir, 'blueprint.yaml'), relativePath: `packages/${name}/blueprint.yaml`, package: name, type: 'package',
    content: {
      ...(url ? { url } : {}),
      generators: generators ?? Object.keys(files).map((file) => ({ command: ['node', file], phase: 'build:validate' })),
    },
  });
}

/** A small contract set the generators read, which passes validation. */
function contracts() {
  return [toDoc({
    path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
    content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: { '/health': { get: { operationId: 'checkHealth', responses: { 200: { description: 'OK' } } } } } },
  })];
}

describe("build's build:validate phase", () => {
  test("runs each package's build:validate-phase generators, its files under dist/PACKAGE-NAME/", () => {
    const pkg = writePackage('@x/tools', { 'generators/count.mjs': COUNTS });
    assert.deepEqual(build([pkg, ...contracts()]).files, [
      { package: '@x/tools', path: 'dist/@x/tools/count.json', content: JSON.stringify({ documents: 2 }) },
    ]);
  });

  test('a generator reads the same input as a validator: the Docs as they are, and the extracts', () => {
    const captures = script("(await import('node:fs')).writeFileSync('input.json', JSON.stringify(input)); return [];");
    const pkg = writePackage('@x/tools', { 'v.mjs': captures });
    build([pkg, ...contracts()]).files;
    const input = JSON.parse(readFileSync(join(root, '@x-tools/input.json'), 'utf8'));
    assert.ok(input.docs.some((doc) => doc.model?.servers), 'a Doc with its model');
    assert.ok(input.extracts.operations.byId.checkHealth, 'the extracts');
  });

  test("each generator is given the set's section for its own package as settings, {} without one", () => {
    const echoes = script("return [{ path: 'settings.json', content: JSON.stringify(input.settings) }];");
    const a = writePackage('@x/a', { 'g.mjs': echoes });
    const b = writePackage('@x/b', { 'g.mjs': echoes });
    const settings = { packages: { '@x/a': { title: 'Permits' } } };
    assert.deepEqual(build([a, b, ...contracts()], { settings }).files.map(({ path, content }) => [path, JSON.parse(content)]), [
      ['dist/@x/a/settings.json', { title: 'Permits' }],
      ['dist/@x/b/settings.json', {}],
    ]);
  });

  test('two packages each write a file of one name, each in its own folder', () => {
    const one = writePackage('@x/one', { 'g.mjs': COUNTS });
    const two = writePackage('@x/two', { 'g.mjs': COUNTS });
    assert.deepEqual(build([one, two, ...contracts()]).files.map((file) => file.path), ['dist/@x/one/count.json', 'dist/@x/two/count.json']);
  });

  test("don't run when validation reports an error, so nothing is made from contracts known to be wrong", () => {
    const pkg = writePackage('@x/tools', { 'g.mjs': COUNTS });
    const broken = toDoc({
      path: join(root, 'set/broken-openapi.yaml'), relativePath: 'broken-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Broken', version: '1', 'x-domain': 'intake' }, paths: ['not a map'] },
    });
    const built = build([pkg, ...contracts(), broken]);
    assert.ok(built.validation.results.some((result) => result.errors.length > 0));
    assert.deepEqual(built.files, []);
  });

  test('a binary file comes back as base64, marked so', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    const pkg = writePackage('@x/tools', { 'g.mjs': script(`return [{ path: 'logo.png', content: ${JSON.stringify(png)}, encoding: 'base64' }];`) });
    assert.deepEqual(build([pkg, ...contracts()]).files, [{ package: '@x/tools', path: 'dist/@x/tools/logo.png', content: png, encoding: 'base64' }]);
  });
});

describe("what's wrong with a generator throws, naming its package and command", () => {
  const failing = (source, generators) => {
    const pkg = writePackage('@x/tools', source === undefined ? {} : { 'g.mjs': source }, generators);
    return () => build([pkg, ...contracts()]).files;
  };

  test("a program that isn't there", () => {
    assert.throws(failing(undefined, [{ command: ['no-such-program-for-blueprint'], phase: 'build:validate' }]), /@x\/tools's generator no-such-program-for-blueprint couldn't be run/);
  });

  test('a command that exits with an error, with what it said', () => {
    assert.throws(failing("console.error('boom'); process.exit(3);"), /@x\/tools's generator node g\.mjs exited with 3\. What it wrote to stderr is above\./);
  });

  test("output that isn't a list of files", () => {
    assert.throws(failing(script("return [{ path: 'a.json' }];")), /isn't a list of files/);
  });

  test("a path outside the package's folder", () => {
    assert.throws(failing(script("return [{ path: '../other/a.json', content: '' }];")), /isn't a list of files/);
  });

  test('two files at one path', () => {
    assert.throws(failing(script("return [{ path: 'a.json', content: '1' }, { path: 'a.json', content: '2' }];")), /both write dist\/@x\/tools\/a\.json/);
  });
});

describe("release's release phase", () => {
  /** Writes the address intake's API has in the release. */
  const ADDRESS = script("return [{ path: 'address.txt', content: docs.find((d) => d.type === 'openapi').content.servers[0].url }];");
  const releasing = (files = { 'g.mjs': ADDRESS }) => writePackage('@x/tools', files, [{ command: ['node', 'g.mjs'], phase: 'release' }]);

  test("runs each package's release-phase generators on the release, with the environment's values", () => {
    const built = build([releasing(), ...contracts()]);
    assert.deepEqual(built.files, [], "the build doesn't run them");
    const released = release(built.docs, { envFile: 'INTAKE_URL=https://intake.example.gov' });
    assert.deepEqual(released.files, [{ package: '@x/tools', path: 'dist/@x/tools/address.txt', content: 'https://intake.example.gov' }]);
    assert.ok(released.validation.ok);
  });

  test("puts the files in the folder the build's own blueprint.yaml names", () => {
    const own = toDoc({ path: join(root, 'set/blueprint.yaml'), relativePath: 'blueprint.yaml', type: 'package', content: { outputs: { dist: 'out' } } });
    const built = build([releasing(), own, ...contracts()]);
    assert.equal(release(built.docs, { envFile: 'INTAKE_URL=https://intake.example.gov' }).files[0].path, 'out/@x/tools/address.txt');
  });

  test("doesn't run them on a release that fails validation", () => {
    const built = build([releasing(), ...contracts()]);
    const broken = built.docs.map((d) => (d.type === 'openapi' ? toDoc({ ...d, content: { ...d.content, paths: [] } }) : d));
    const released = release(broken, { envFile: 'INTAKE_URL=https://intake.example.gov' });
    assert.ok(!released.validation.ok);
    assert.deepEqual(released.files, []);
  });
});

/** An OpenAPI document of its own domain, as YAML. */
const AUDIT = `openapi: 3.1.0
info: { title: Audit, version: '1', x-domain: audit }
paths:
  /audit-health:
    get:
      operationId: checkAuditHealth
      responses: { '200': { description: OK } }
`;

/** An overlay that describes intake's API. */
const DESCRIBES = `overlay: 1.0.0
info: { title: Describe intake, version: '1', x-domain: intake }
actions:
  - target: $.info
    update: { description: Described by a generator. }
`;

/** A package whose one generator, in the phase, returns the files. */
const generating = (phase, files) => writePackage(
  '@x/audit',
  { 'g.mjs': script(`return ${JSON.stringify(Object.entries(files).map(([path, content]) => ({ path, content })))};`) },
  [{ command: ['node', 'g.mjs'], phase }],
  'https://example.org/audit/',
);

describe('the phases whose contracts join the set', () => {
  for (const phase of ['build:load', 'build:overlay', 'build:core']) {
    test(`${phase}: a contract joins the set under generated/PACKAGE-NAME/, with its package's URL, and is validated`, () => {
      const built = build([generating(phase, { 'audit-openapi.yaml': AUDIT }), ...contracts()]);
      const doc = built.docs.find((d) => d.relativePath === 'generated/@x/audit/audit-openapi.yaml');
      assert.equal(doc?.type, 'openapi');
      assert.equal(doc.url, 'https://example.org/audit/audit-openapi.yaml');
      assert.equal(doc.package, '@x/audit');
      assert.ok(built.validation.results.some((result) => result.path === doc.path), 'validated');
      assert.deepEqual(built.manifest.packages.find((entry) => entry.folder === 'generated/@x/audit'), { name: '@x/audit', url: 'https://example.org/audit/', folder: 'generated/@x/audit' });
    });

    test(`${phase}: an overlay changes a document already in the set`, () => {
      const built = build([generating(phase, { 'describe.yaml': DESCRIBES }), ...contracts()]);
      assert.equal(built.docs.find((d) => d.relativePath === 'intake-openapi.yaml').content.info.description, 'Described by a generator.');
    });
  }

  test("run in the order overlays apply: a package's before the set's own, whatever order the documents are in", () => {
    const sample = (lang) => script(`return [{ path: 'samples.yaml', content: ${JSON.stringify(`overlay: 1.1.0
info: { title: Samples, version: '1' }
actions:
  - target: $.paths['/health'].get
    update: { x-codeSamples: [{ lang: ${lang}, source: check }] }
`)} }];`);
    const pkg = writePackage('@x/curl', { 'g.mjs': sample('curl') }, [{ command: ['node', 'g.mjs'], phase: 'build:core' }]);
    const own = writePackage('@x/set', { 'g.mjs': sample('Python') }, [{ command: ['node', 'g.mjs'], phase: 'build:core' }]);
    const set = toDoc({ path: own.path, relativePath: 'blueprint.yaml', package: own.package, type: 'package', content: own.content });

    const built = build([set, pkg, ...contracts()]);
    const samples = built.docs.find((d) => d.relativePath === 'intake-openapi.yaml').content.paths['/health'].get['x-codeSamples'];
    assert.deepEqual(samples.map((s) => s.lang), ['curl', 'Python']);
  });

  test("an overlay's $ref names a file the generator returned, relative to the overlay", () => {
    const replacing = `overlay: 1.0.0
info: { title: Describe intake, version: '1', x-domain: intake }
actions:
  - target: $.info.description
    replace: { $ref: ./replacements/info.yaml#/Description }
`;
    const withDescription = DESCRIBES;
    const built = build([generating('build:overlay', {
      'overlays/describe.yaml': withDescription,
      'overlays/replace.yaml': replacing,
      'overlays/replacements/info.yaml': 'Description: Replaced by a generator.\n',
    }), ...contracts()]);
    assert.equal(built.docs.find((d) => d.relativePath === 'intake-openapi.yaml').content.info.description, 'Replaced by a generator.');
  });

  test("an overlay's $ref to a file no generator returned throws, naming it", () => {
    const replacing = `overlay: 1.0.0
info: { title: Describe intake, version: '1', x-domain: intake }
actions:
  - target: $.info
    replace: { $ref: ./missing.yaml }
`;
    assert.throws(() => build([generating('build:overlay', { 'replace.yaml': replacing }), ...contracts()]), /Replacement file not found among the generators' files: generated\/@x\/audit\/missing\.yaml/);
  });

  test('outputs.generators chooses the folder, and the manifest follows it', () => {
    const built = build([generating('build:load', { 'audit-openapi.yaml': AUDIT, 'notes.txt': 'Not a contract.' }), ...contracts()], { settings: { outputs: { generators: 'out/gen' } } });
    assert.ok(built.docs.some((d) => d.relativePath === 'out/gen/@x/audit/audit-openapi.yaml'));
    assert.deepEqual(built.files.map((file) => file.path), ['out/gen/@x/audit/notes.txt']);
    assert.ok(built.manifest.packages.some((entry) => entry.folder === 'out/gen/@x/audit'));
  });

  test("the set's own files in the generators' folder fail the build, saying how to choose another", () => {
    const own = toDoc({ path: join(root, 'set/generated/forms/intake.yaml'), relativePath: 'generated/forms/intake.yaml', type: 'schema', content: { type: 'object' } });
    assert.throws(() => build([...contracts(), own]), /generated\/ is where generators' files go in the build, but the set has files there: generated\/forms\/intake\.yaml\. Choose another folder with outputs\.generators in blueprint\.yaml/);
  });

  test("the set's own files in the folder for people fail the build too", () => {
    const own = toDoc({ path: join(root, 'set/dist/forms/intake.yaml'), relativePath: 'dist/forms/intake.yaml', type: 'schema', content: { type: 'object' } });
    assert.throws(() => build([...contracts(), own]), /dist\/ is where generators' files go in the build, but the set has files there: dist\/forms\/intake\.yaml\. Choose another folder with outputs\.dist/);
  });

  test("core's steps finish what build:overlay adds, and not what build:core adds", () => {
    const servers = (phase) => build([generating(phase, { 'audit-openapi.yaml': AUDIT }), ...contracts()])
      .docs.find((d) => d.relativePath === 'generated/@x/audit/audit-openapi.yaml').content.servers;
    assert.deepEqual(servers('build:overlay'), [{ url: '${AUDIT_URL}' }]);
    assert.equal(servers('build:core'), undefined);
  });

  test("a contract that's wrong is reported by validation, so build:validate's generators don't run", () => {
    const broken = "openapi: 3.1.0\ninfo: { title: Broken, version: '1', x-domain: audit }\npaths: [not a map]\n";
    const built = build([generating('build:core', { 'broken-openapi.yaml': broken }), writePackage('@x/tools', { 'g.mjs': COUNTS }), ...contracts()]);
    assert.ok(built.validation.results.some((result) => result.errors.length > 0));
    assert.deepEqual(built.files, []);
  });

  test("a file that isn't .yaml is written as it is, not added to the set", () => {
    const built = build([generating('build:load', { 'notes.txt': 'Not a contract.' }), ...contracts()]);
    assert.deepEqual(built.files, [{ package: '@x/audit', path: 'generated/@x/audit/notes.txt', content: 'Not a contract.' }]);
    assert.ok(!built.docs.some((d) => d.relativePath?.endsWith('notes.txt')));
  });

  test("a .yaml file that isn't YAML throws, naming the package and file", () => {
    assert.throws(() => build([generating('build:load', { 'bad.yaml': 'a: [' }), ...contracts()]), /@x\/audit's generator returned generated\/@x\/audit\/bad\.yaml, which isn't YAML/);
  });

  test('a contract with a URL a document already has throws, naming both', () => {
    const own = toDoc({ path: join(root, 'audit-openapi.yaml'), relativePath: 'packages/@x/audit/audit-openapi.yaml', url: 'https://example.org/audit/audit-openapi.yaml', package: '@x/audit', type: 'openapi', content: { openapi: '3.1.0', info: { title: 'A', version: '1', 'x-domain': 'audit' }, paths: {} } });
    assert.throws(() => build([generating('build:load', { 'audit-openapi.yaml': AUDIT }), own, ...contracts()]), /URL https:\/\/example\.org\/audit\/audit-openapi\.yaml is packages\/@x\/audit\/audit-openapi\.yaml's too/);
  });
});

describe("the set's overlays on a package's blueprint.yaml", () => {
  /** The set's own blueprint.yaml, with its own generator. */
  const ownSet = () => {
    const pkg = writePackage('@x/set', { 'own.mjs': script("return [{ path: 'tools.json', content: 'ours' }];") }, [{ command: ['node', 'own.mjs'], phase: 'build:validate' }]);
    return toDoc({ ...pkg, relativePath: 'blueprint.yaml' });
  };
  const removesTools = {
    overlay: '1.0.0',
    info: { title: 'Use our own tool generator', version: '1' },
    extends: 'packages/@x/tools/blueprint.yaml',
    actions: [{ target: "$.generators[?(@.phase == 'build:validate')]", remove: true }],
  };

  test("apply while loading, so a package's generator can be replaced with the set's own", () => {
    const tools = writePackage('@x/tools', { 'g.mjs': script("return [{ path: 'tools.json', content: 'theirs' }];") });
    const built = build([tools, ownSet(), ...contracts()], { overlays: [removesTools] });
    assert.deepEqual(built.files.map(({ path, content }) => ({ path, content })), [{ path: 'dist/@x/set/tools.json', content: 'ours' }]);
  });

  test("a package's own overlay that changes a blueprint.yaml is refused", () => {
    const tools = writePackage('@x/tools', { 'g.mjs': COUNTS });
    const own = toDoc({ path: join(root, 'o.yaml'), relativePath: 'packages/@x/other/overlays/o.yaml', package: '@x/other', type: 'overlay', content: removesTools });
    assert.throws(() => build([tools, own, ...contracts()]), /Use our own tool generator changes packages\/@x\/tools\/blueprint\.yaml, a package's blueprint\.yaml, which only the set's own overlays can/);
  });

  test("a generator's overlay that changes a blueprint.yaml is refused", () => {
    const tools = writePackage('@x/tools', { 'g.mjs': COUNTS });
    const overlay = `overlay: 1.0.0\ninfo: { title: Use our own tool generator, version: '1' }\nextends: packages/@x/tools/blueprint.yaml\nactions:\n  - target: $.generators\n    remove: true\n`;
    assert.throws(() => build([tools, generating('build:overlay', { 'o.yaml': overlay }), ...contracts()]), /changes packages\/@x\/tools\/blueprint\.yaml, a package's blueprint\.yaml, which only the set's own overlays can/);
  });

  test("an overlay that doesn't extend a blueprint.yaml never changes one", () => {
    const tools = writePackage('@x/tools', { 'g.mjs': COUNTS });
    const loose = { ...removesTools, extends: undefined, actions: [{ target: '$.generators', remove: true }] };
    assert.throws(() => build([tools, ...contracts()], { overlays: [loose] }), /Target \$\.generators does not exist in any file/);
  });
});

describe("the build's digest", () => {
  test('names the contracts: the same contracts give the same digest, and a change another', () => {
    const first = build(contracts()).manifest.build;
    assert.match(first, /^sha256:[0-9a-f]{64}$/);
    assert.equal(build(contracts()).manifest.build, first);
    const changed = contracts().map((d) => toDoc({ ...d, content: { ...d.content, info: { ...d.content.info, version: '2' } } }));
    assert.notEqual(build(changed).manifest.build, first);
  });
});
