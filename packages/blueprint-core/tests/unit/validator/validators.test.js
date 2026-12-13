/**
 * A package's validators (blueprint.yaml, validators): each runs on the whole
 * set, its findings are shown under its package's name, it reports only on
 * contracts of its own package's types, and anything wrong with a validator
 * itself fails validation on its package's blueprint.yaml.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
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

/** Reports every item whose id an earlier item has, in each checklist. */
const DUPLICATES = `
export default function ({ docs }) {
  const findings = [];
  for (const doc of docs.filter((d) => d.content?.$schema === ${JSON.stringify(CHECKLIST)})) {
    const seen = new Set();
    doc.content.items.forEach((item, i) => {
      if (seen.has(item.id)) findings.push({ rule: 'duplicate-item-id', message: 'Give each item an id of its own.', path: doc.path + '#/items/' + i + '/id' });
      seen.add(item.id);
    });
  }
  return findings;
}
`;

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'package-validators-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A package folder with a package.json and the given validator modules; returns its blueprint.yaml as a document. */
function writePackage(dir, name, modules, validators = Object.keys(modules)) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name }));
  for (const [file, source] of Object.entries(modules)) {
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
    const reportsForms = `export default ({ docs }) => docs.filter((d) => d.content?.$schema === ${JSON.stringify(FORM)}).map((d) => ({ rule: 'bad', message: 'm', path: d.path }));`;
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': reportsForms });
    const { schema, form, otherForm } = contracts();
    assert.deepEqual(findings([pkg, schema, form, otherForm]).errors, [{ rule: 'validator-out-of-scope', path: pkg.path }]);
  });

  test('a finding on a document not in the set is refused', () => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': "export default () => [{ rule: 'bad', message: 'm', path: '/nowhere.yaml' }];" });
    assert.deepEqual(findings([pkg]).errors, [{ rule: 'validator-unknown-document', path: pkg.path }]);
  });

  test('what a validator is given matches Input', () => {
    const captures = "export default (input) => { globalThis.validatorInput = input; return []; };";
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': captures });
    const { schema, checklist } = contracts();
    findings([pkg, schema, checklist]);
    const check = definitionCheck(definitions, 'Input');
    assert.ok(check(globalThis.validatorInput), JSON.stringify(check.errors));
    delete globalThis.validatorInput;
  });

  test("each document is a Doc, which core's public functions read", () => {
    const captures = "export default (input) => { globalThis.validatorInput = input; return []; };";
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': captures });
    const api = toDoc({
      path: join(root, 'set/intake-openapi.yaml'), relativePath: 'intake-openapi.yaml', type: 'openapi',
      content: { openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths: { '/incomes': { post: { operationId: 'createIncome', responses: { 201: { description: 'Created' } } } } } },
    });
    findings([pkg, api]);
    const { docs } = globalThis.validatorInput;
    delete globalThis.validatorInput;
    assert.equal(typeof docs[0].model, 'function');
    assert.ok(extract(docs, 'operations').all.some((op) => op.id === 'createIncome'));
  });

  test("each validator gets its own copy of the set, so it can't change what's validated", () => {
    const mutates = "export default ({ docs }) => { for (const d of docs) d.content = null; return []; };";
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', { 'v.mjs': mutates });
    const { schema, checklist } = contracts();
    findings([pkg, schema, checklist]);
    assert.equal(checklist.content.items.length, 2);
  });

  test('in a build, the validators are found in the package installed where the build is', () => {
    writePackage(join(root, 'node_modules/@x/checklists'), '@x/checklists', { 'v.mjs': DUPLICATES });
    // The build's copy of the package's blueprint.yaml, with no JavaScript beside it.
    const built = toDoc({
      path: join(root, 'build/packages/@x/checklists/blueprint.yaml'), relativePath: 'packages/@x/checklists/blueprint.yaml',
      package: '@x/checklists', type: 'package', content: { url: 'https://example.org/checklists/', validators: ['v.mjs'] },
    });
    const { schema, checklist } = contracts();
    assert.deepEqual(findings([built, schema, checklist]).errors, [{ rule: '@x/checklists/duplicate-item-id', path: `${checklist.path}#/items/1/id` }]);
  });
});

describe("what's wrong with a validator fails validation on its package's blueprint.yaml", () => {
  const failing = (source, validators) => {
    const pkg = writePackage(join(root, 'checklists'), '@x/checklists', source === undefined ? {} : { 'v.mjs': source }, validators ?? ['v.mjs']);
    const { schema, checklist } = contracts();
    return { pkg, rules: findings([pkg, schema, checklist]).errors };
  };

  test('a file that isn\'t there', () => {
    const { pkg, rules } = failing(undefined);
    assert.deepEqual(rules, [{ rule: 'validator-not-found', path: pkg.path }]);
  });

  test('a file outside the package', () => {
    const { pkg, rules } = failing(undefined, ['../elsewhere.mjs']);
    assert.deepEqual(rules, [{ rule: 'validator-outside-package', path: pkg.path }]);
  });

  test("a module that doesn't load", () => {
    const { pkg, rules } = failing('export default (');
    assert.deepEqual(rules, [{ rule: 'validator-not-loaded', path: pkg.path }]);
  });

  test('no default export that is a function', () => {
    const { pkg, rules } = failing('export const check = () => [];');
    assert.deepEqual(rules, [{ rule: 'validator-not-a-function', path: pkg.path }]);
  });

  test('a validator that throws', () => {
    const { pkg, rules } = failing("export default () => { throw new Error('boom'); };");
    assert.deepEqual(rules, [{ rule: 'validator-threw', path: pkg.path }]);
  });

  test('a validator that returns a promise', () => {
    const { pkg, rules } = failing('export default async () => [];');
    assert.deepEqual(rules, [{ rule: 'validator-not-synchronous', path: pkg.path }]);
  });

  test("output that isn't a list of findings", () => {
    const { pkg, rules } = failing("export default () => [{ rule: 'Not Dashes', message: 'm', path: 'p' }];");
    assert.deepEqual(rules, [{ rule: 'validator-output-invalid', path: pkg.path }]);
  });

  test("a package that isn't installed where a build is validated", () => {
    const built = toDoc({
      path: join(root, 'build/packages/@x/missing/blueprint.yaml'), relativePath: 'packages/@x/missing/blueprint.yaml',
      package: '@x/missing', type: 'package', content: { validators: ['v.mjs'] },
    });
    assert.deepEqual(findings([built]).errors, [{ rule: 'validator-package-not-installed', path: built.path }]);
  });

  test('a blueprint.yaml with no package name', () => {
    const unnamed = toDoc({ path: join(root, 'set/blueprint.yaml'), relativePath: 'blueprint.yaml', type: 'package', content: { validators: ['v.mjs'] } });
    assert.deepEqual(findings([unnamed]).errors, [{ rule: 'validator-without-package', path: unnamed.path }]);
  });
});
