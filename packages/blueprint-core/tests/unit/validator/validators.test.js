/**
 * A package's validators (blueprint.yaml, validators): each is a command that
 * reads the set as JSON on stdin and writes what it found on stdout, its
 * findings are shown under its package's name, it reports only on contracts
 * of its own package's types, and anything wrong with a validator itself
 * fails validation on its package's blueprint.yaml.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validatorFindings } from '../../../src/validator/validators.js';
import { validate } from '../../../src/validate.js';
import { extract } from '../../../src/extract.js';
import { definitionCheck } from '../../../src/validator/definitions.js';
import { readYaml } from '../../../src/load.js';
import { toDoc } from '../../../src/doc.js';
import { baseContractsDir } from '../../../src/paths.js';

const definitions = readYaml(join(baseContractsDir, 'defs/validators.yaml'));

const CHECKLIST = 'https://example.org/checklists/schemas/checklist-schema.yaml';
const FORM = 'https://example.org/forms/schemas/form-schema.yaml';

/** A validator script: reads the Input from stdin, gives its docs to `body`, and prints what `body` returns. */
const script = (body) => `
let text = '';
for await (const chunk of process.stdin) text += chunk;
const input = JSON.parse(text);
const { docs } = input;
const findings = (() => { ${body} })();
process.stdout.write(JSON.stringify(findings));
`;

/** Reports every item whose id an earlier item has, in each checklist. */
const DUPLICATES = script(`
  const findings = [];
  for (const doc of docs.filter((d) => d.content?.$schema === ${JSON.stringify(CHECKLIST)})) {
    const seen = new Set();
    doc.content.items.forEach((item, i) => {
      if (seen.has(item.id)) findings.push({ rule: 'duplicate-item-id', message: 'Give each item an id of its own.', path: doc.path + '#/items/' + i + '/id' });
      seen.add(item.id);
    });
  }
  return findings;
`);

/** Saves the Input it's given beside itself, and finds nothing. */
const CAPTURES = script(`
  (await import('node:fs')).writeFileSync('input.json', JSON.stringify(input));
  return [];
`).replace('const findings = (() => {', 'const findings = await (async () => {');

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'package-validators-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A package folder with a package.json and the given files; returns its blueprint.yaml as a document. */
function writePackage(dir, name, files, validators = Object.keys(files).map((file) => ({ command: ['node', file] }))) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), source);
  }
  return toDoc({ path: join(dir, 'blueprint.yaml'), relativePath: 'blueprint.yaml', package: name, type: 'package', content: { url: 'https://example.org/checklists/', validators } });
}

/** The checklists package's schema, and a set's checklist with a duplicate id. */
function contracts() {
  const schema = toDoc({ path: join(root, 'checklists/schemas/checklist-schema.yaml'), relativePath: 'schemas/checklist-schema.yaml', url: CHECKLIST, package: '@x/checklists', type: 'schema', content: { type: 'object' } });
  const form = toDoc({ path: join(root, 'forms/schemas/form-schema.yaml'), relativePath: 'schemas/form-schema.yaml', url: FORM, package: '@x/forms', type: 'schema', content: { type: 'object' } });
  const checklist = toDoc({
    path: join(root, 'set/documents.yaml'), relativePath: 'documents.yaml', type: 'custom', domain: 'intake',
    content: { $schema: CHECKLIST, domain: 'intake', items: [{ id: 'identity' }, { id: 'identity' }] },
  });
  const otherForm = toDoc({ path: join(root, 'set/form.yaml'), relativePath: 'form.yaml', type: 'custom', domain: 'intake', content: { $schema: FORM, domain: 'intake' } });
  return { schema, form, checklist, otherForm };
}

/** Every finding, as rule and path, errors then warnings. */
function findings(docs) {
  const { errors, warnings } = validatorFindings(docs, definitions);
  const flat = (map) => [...map.values()].flat().map(({ rule, path }) => ({ rule, path }));
  return { errors: flat(errors), warnings: flat(warnings) };
}

/** The Input the capturing validator was given, run on these documents. */
function capturedInput(docs) {
  const dir = join(root, 'checklists');
  const pkg = writePackage(dir, '@x/checklists', { 'v.mjs': CAPTURES });
  findings([pkg, ...docs]);
  return JSON.parse(readFileSync(join(dir, 'input.json'), 'utf8'));
}

describe('package validators', () => {
  test("a finding is shown under the package's name, on the document it names", () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'validators/duplicates.mjs': DUPLICATES });
    const { schema, checklist } = contracts();
    const { errors } = validatorFindings([pkg, schema, checklist], definitions);
    assert.deepEqual(errors.get(checklist.path), [{
      rule: '@x/checklists/duplicate-item-id', message: 'Give each item an id of its own.', path: `${checklist.path}#/items/1/id`,
    }]);
  });

  test('validate reports it, and fails', () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'validators/duplicates.mjs': DUPLICATES });
    const { schema, checklist } = contracts();
    const result = validate([pkg, schema, checklist]);
    const reported = result.results.find((r) => r.path === checklist.path);
    assert.equal(reported.ok, false);
    assert.ok(reported.errors.some((e) => e.rule === '@x/checklists/duplicate-item-id'));
  });

  test("the report shows where in the document each finding is", () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'validators/duplicates.mjs': DUPLICATES });
    const { schema, checklist } = contracts();
    assert.match(validate([pkg, schema, checklist]).report, /error {3}@x\/checklists\/duplicate-item-id \(at \/items\/1\/id\): Give each item/);
  });

  test('a finding with severity warning is a warning', () => {
    const warn = DUPLICATES.replace("rule: 'duplicate-item-id'", "rule: 'duplicate-item-id', severity: 'warning'");
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': warn });
    const { schema, checklist } = contracts();
    assert.deepEqual(findings([pkg, schema, checklist]), {
      errors: [], warnings: [{ rule: '@x/checklists/duplicate-item-id', path: `${checklist.path}#/items/1/id` }],
    });
  });

  test("a finding on a contract of another package's type is refused", () => {
    const reportsForms = script(`return docs.filter((d) => d.content?.$schema === ${JSON.stringify(FORM)}).map((d) => ({ rule: 'bad', message: 'm', path: d.path }));`);
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': reportsForms });
    const { schema, form, otherForm } = contracts();
    assert.deepEqual(findings([pkg, schema, form, otherForm]).errors, [{ rule: 'validator-out-of-scope', path: pkg.path }]);
  });

  test('a finding on a document not in the set is refused', () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': script("return [{ rule: 'bad', message: 'm', path: '/nowhere.yaml' }];") });
    assert.deepEqual(findings([pkg]).errors, [{ rule: 'validator-unknown-document', path: pkg.path }]);
  });

  test('what a validator is given matches Input', () => {
    const { schema, checklist } = contracts();
    const check = definitionCheck(definitions, 'Input');
    const input = capturedInput([schema, checklist]);
    assert.ok(check(input), JSON.stringify(check.errors));
  });

  test("a ref into another document is resolved in extracts.references: the document and what it points at there", () => {
    const shared = toDoc({ path: join(root, 'set/shared.yaml'), relativePath: 'shared.yaml', type: 'schema', content: { $defs: { Money: { type: 'number' } } } });
    const api = toDoc({
      path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: {}, components: { schemas: { Income: { properties: { amount: { $ref: './shared.yaml#/$defs/Money' } } } } } },
    });
    const { extracts } = capturedInput([shared, api]);
    const [reference] = extracts.references.filter((r) => r.from === api.path);
    assert.deepEqual(reference, { from: api.path, ref: './shared.yaml#/$defs/Money', document: shared.path, resolved: true, target: { type: 'number' } });
  });

  test("an OpenAPI document's model names each resource's parent by its collection path", () => {
    const api = toDoc({
      path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: { '/applications/{applicationId}': {}, '/applications/{applicationId}/incomes/{incomeId}': {} } },
    });
    const { docs } = capturedInput([api]);
    const { resources } = docs.find((d) => d.path === api.path).model;
    assert.deepEqual(resources.map((r) => [r.paths.item, r.parent]), [
      ['/applications/{applicationId}', null],
      ['/applications/{applicationId}/incomes/{incomeId}', '/applications'],
    ]);
  });

  test("each document is the Doc exactly as core has it, and extracts hold what extract reads out", () => {
    const api = toDoc({
      path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: { '/incomes': { post: { operationId: 'createIncome', responses: { 201: { description: 'Created' } } } } } },
    });
    const { docs, extracts } = capturedInput([api]);
    assert.deepEqual(docs.find((d) => d.path === api.path), JSON.parse(JSON.stringify(api)));
    assert.deepEqual(extracts.operations.byId.createIncome.map((op) => op.file), ['intake-openapi.yaml']);
    assert.deepEqual(extracts.operations, JSON.parse(JSON.stringify(extract([api], 'operations'))));
  });

  test("in a package's build of itself, its validators are found in the package above the build", () => {
    writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': DUPLICATES });
    const built = toDoc({
      path: join(root, 'checklists/build/blueprint.yaml'), relativePath: 'blueprint.yaml',
      package: '@x/checklists', type: 'package', content: { url: 'https://example.org/checklists/', validators: [{ command: ['node', 'v.mjs'] }] },
    });
    const { schema, checklist } = contracts();
    assert.deepEqual(findings([built, schema, checklist]).errors, [{ rule: '@x/checklists/duplicate-item-id', path: `${checklist.path}#/items/1/id` }]);
  });

  test('in a build, the validators are found in the package installed where the build is', () => {
    writePackage(join(root, 'node_modules/@x/checklists'), '@x/checklists', { 'v.mjs': DUPLICATES });
    // The build's copy of the package's blueprint.yaml, with no scripts beside it.
    const built = toDoc({
      path: join(root, 'build/packages/@x/checklists/blueprint.yaml'), relativePath: 'packages/@x/checklists/blueprint.yaml',
      package: '@x/checklists', type: 'package', content: { url: 'https://example.org/checklists/', validators: [{ command: ['node', 'v.mjs'] }] },
    });
    const { schema, checklist } = contracts();
    assert.deepEqual(findings([built, schema, checklist]).errors, [{ rule: '@x/checklists/duplicate-item-id', path: `${checklist.path}#/items/1/id` }]);
  });
});

describe("what's wrong with a validator fails validation on its package's blueprint.yaml", () => {
  const failing = (source, validators) => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', source === undefined ? {} : { 'v.mjs': source }, validators ?? [{ command: ['node', 'v.mjs'] }]);
    const { schema, checklist } = contracts();
    return { pkg, rules: findings([pkg, schema, checklist]).errors };
  };

  test("a program that isn't there", () => {
    const { pkg, rules } = failing(undefined, [{ command: ['no-such-program-for-blueprint'] }]);
    assert.deepEqual(rules, [{ rule: 'validator-not-run', path: pkg.path }]);
  });

  test('a command that exits with an error, with what it said', () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': "console.error('boom'); process.exit(3);" });
    const { schema, checklist } = contracts();
    const { errors } = validatorFindings([pkg, schema, checklist], definitions);
    const [finding] = errors.get(pkg.path);
    assert.equal(finding.rule, 'validator-failed');
    assert.match(finding.message, /exited with 3\. What it wrote to stderr is above\./);
  });

  test("a script that isn't there", () => {
    const { pkg, rules } = failing(undefined);
    assert.deepEqual(rules, [{ rule: 'validator-failed', path: pkg.path }]);
  });

  test("a validator that doesn't read its input is judged by what it writes", () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': "process.stdout.write('[]');" });
    const { schema, checklist } = contracts();
    assert.deepEqual(findings([pkg, schema, checklist]).errors, []);
  });

  test("output that isn't JSON", () => {
    const { pkg, rules } = failing("process.stdout.write('not json');");
    assert.deepEqual(rules, [{ rule: 'validator-output-invalid', path: pkg.path }]);
  });

  test("output that isn't a list of findings", () => {
    const { pkg, rules } = failing(script("return [{ rule: 'Not Dashes', message: 'm', path: 'p' }];"));
    assert.deepEqual(rules, [{ rule: 'validator-output-invalid', path: pkg.path }]);
  });

  test("a package that isn't installed where a build is validated", () => {
    const built = toDoc({
      path: join(root, 'build/packages/@x/missing/blueprint.yaml'), relativePath: 'packages/@x/missing/blueprint.yaml',
      package: '@x/missing', type: 'package', content: { validators: [{ command: ['node', 'v.mjs'] }] },
    });
    assert.deepEqual(findings([built]).errors, [{ rule: 'validator-package-not-installed', path: built.path }]);
  });

  test('a blueprint.yaml with no package name', () => {
    const unnamed = toDoc({ path: join(root, 'set/blueprint.yaml'), relativePath: 'blueprint.yaml', type: 'package', content: { validators: [{ command: ['node', 'v.mjs'] }] } });
    assert.deepEqual(findings([unnamed]).errors, [{ rule: 'validator-without-package', path: unnamed.path }]);
  });
});
