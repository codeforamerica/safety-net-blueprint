/**
 * A set's settings for the packages it uses (blueprint.yaml, `packages`):
 * each section checked against the JSON Schema its package writes in its own
 * blueprint.yaml as `settingsSchema`.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageSettings } from '../../../src/validator/package-settings-validator.js';
import { toDoc } from '../../../src/doc.js';

/** The set's blueprint.yaml, with these sections. */
const setWith = (packages) => toDoc({
  path: '/set/blueprint.yaml', relativePath: 'blueprint.yaml', package: '@x/set', type: 'package',
  content: { sources: ['contracts'], ...(packages ? { packages } : {}) },
});

/** Its settings schema: a title is required, and refers to a shared definition by a relative $ref. */
const SETTINGS_SCHEMA = {
  type: 'object', required: ['title'], additionalProperties: false,
  properties: { title: { $ref: 'schemas/text.yaml' } },
};

/** The explorer package's blueprint.yaml, with its settings schema. */
const explorer = (settingsSchema = SETTINGS_SCHEMA) => toDoc({
  path: '/set/packages/@x/explorer/blueprint.yaml', relativePath: 'packages/@x/explorer/blueprint.yaml', package: '@x/explorer', type: 'package',
  content: { sources: ['contracts'], url: 'https://example.org/explorer/', ...(settingsSchema ? { settingsSchema } : {}) },
});

/** The shared definition, one of the package's contracts. */
const text = toDoc({
  path: '/set/packages/@x/explorer/schemas/text.yaml', relativePath: 'packages/@x/explorer/schemas/text.yaml',
  url: 'https://example.org/explorer/schemas/text.yaml', package: '@x/explorer',
  content: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'string', minLength: 1 },
});

const found = (docs) => packageSettings({ docs }).map(({ rule, path }) => ({ rule, path }));

test('a section that matches its schema, through a $ref to another of its documents, has no finding', () => {
  assert.deepEqual(found([setWith({ '@x/explorer': { title: 'Permits' } }), explorer(), text]), []);
});

test("a settingsSchema's own definitions are reached from blueprint.yaml's root, as a schema inside a document's are", () => {
  const pkg = explorer({
    type: 'object', properties: { color: { $ref: '#/settingsSchema/$defs/color' } },
    $defs: { color: { type: 'string', pattern: '^#[0-9a-f]{6}$' } },
  });
  assert.deepEqual(found([setWith({ '@x/explorer': { color: '#1d4f91' } }), pkg]), []);
  assert.deepEqual(found([setWith({ '@x/explorer': { color: 'blue' } }), pkg]).map(({ rule }) => rule), ['package-settings-invalid']);
});

test("a section that doesn't match is reported where it's written", () => {
  const set = setWith({ '@x/explorer': { title: '', color: 'red' } });
  const findings = packageSettings({ docs: [set, explorer(), text] });
  assert.deepEqual(findings.map(({ rule, path }) => ({ rule, path })), [{ rule: 'package-settings-invalid', path: `${set.path}#/packages/@x~1explorer` }]);
  assert.match(findings[0].message, /settingsSchema in its blueprint\.yaml/);
});

test('no section is checked as {}, so a required setting left out is reported on the set', () => {
  const set = setWith();
  assert.deepEqual(found([set, explorer(), text]), [{ rule: 'package-settings-invalid', path: set.path }]);
});

test("a section for a package the set doesn't use is reported", () => {
  const set = setWith({ '@x/other': {} });
  assert.deepEqual(found([set]), [{ rule: 'unknown-package-settings', path: `${set.path}#/packages/@x~1other` }]);
});

test('a section for a package with no settingsSchema is reported', () => {
  const set = setWith({ '@x/explorer': { title: 'Permits' } });
  assert.deepEqual(found([set, explorer(null)]), [{ rule: 'package-takes-no-settings', path: `${set.path}#/packages/@x~1explorer` }]);
});

test("a settingsSchema that isn't a JSON Schema is reported on the package", () => {
  const pkg = explorer({ type: 'text' });
  assert.deepEqual(found([setWith(), pkg]), [{ rule: 'settings-schema-invalid', path: `${pkg.path}#/settingsSchema` }]);
});

test('a settingsSchema whose $ref names nothing is reported on the package', () => {
  const pkg = explorer({ type: 'object', properties: { title: { $ref: 'schemas/missing.yaml' } } });
  assert.deepEqual(found([setWith(), pkg]), [{ rule: 'settings-schema-invalid', path: `${pkg.path}#/settingsSchema` }]);
});
