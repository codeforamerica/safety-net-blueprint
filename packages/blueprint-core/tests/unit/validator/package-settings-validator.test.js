/**
 * A set's settings for the packages it uses (blueprint.yaml, `packages`):
 * each section checked against the JSON Schema its package names with
 * `settingsSchema`, one of the package's own contracts.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageSettings } from '../../../src/validator/package-settings-validator.js';
import { toDoc } from '../../../src/doc.js';

const SCHEMA_URL = 'https://example.org/explorer/schemas/explorer-settings.yaml';

/** The set's blueprint.yaml, with these sections. */
const setWith = (packages) => toDoc({
  path: '/set/blueprint.yaml', relativePath: 'blueprint.yaml', package: '@x/set', type: 'package',
  content: { sources: ['contracts'], ...(packages ? { packages } : {}) },
});

/** The explorer package's blueprint.yaml, naming its settings schema. */
const explorer = (settingsSchema = SCHEMA_URL) => toDoc({
  path: '/set/packages/@x/explorer/blueprint.yaml', relativePath: 'packages/@x/explorer/blueprint.yaml', package: '@x/explorer', type: 'package',
  content: { sources: ['contracts'], url: 'https://example.org/explorer/', ...(settingsSchema ? { settingsSchema } : {}) },
});

/** Its settings schema: a title is required, and refers to a shared definition. */
const schemas = [
  toDoc({
    path: '/set/packages/@x/explorer/schemas/explorer-settings.yaml', relativePath: 'packages/@x/explorer/schemas/explorer-settings.yaml',
    url: SCHEMA_URL, package: '@x/explorer',
    content: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object', required: ['title'], additionalProperties: false,
      properties: { title: { $ref: 'text.yaml' } },
    },
  }),
  toDoc({
    path: '/set/packages/@x/explorer/schemas/text.yaml', relativePath: 'packages/@x/explorer/schemas/text.yaml',
    url: 'https://example.org/explorer/schemas/text.yaml', package: '@x/explorer',
    content: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'string', minLength: 1 },
  }),
];

const found = (docs) => packageSettings({ docs }).map(({ rule, path }) => ({ rule, path }));

test('a section that matches its schema, through a $ref to another of its documents, has no finding', () => {
  assert.deepEqual(found([setWith({ '@x/explorer': { title: 'Permits' } }), explorer(), ...schemas]), []);
});

test("a section that doesn't match is reported where it's written", () => {
  const set = setWith({ '@x/explorer': { title: '', color: 'red' } });
  const findings = packageSettings({ docs: [set, explorer(), ...schemas] });
  assert.deepEqual(findings.map(({ rule, path }) => ({ rule, path })), [{ rule: 'package-settings-invalid', path: `${set.path}#/packages/@x~1explorer` }]);
  assert.match(findings[0].message, /explorer-settings\.yaml/);
});

test('no section is checked as {}, so a required setting left out is reported on the set', () => {
  const set = setWith();
  assert.deepEqual(found([set, explorer(), ...schemas]), [{ rule: 'package-settings-invalid', path: set.path }]);
});

test("a section for a package the set doesn't use is reported", () => {
  const set = setWith({ '@x/other': {} });
  assert.deepEqual(found([set]), [{ rule: 'unknown-package-settings', path: `${set.path}#/packages/@x~1other` }]);
});

test('a section for a package with no settingsSchema is reported', () => {
  const set = setWith({ '@x/explorer': { title: 'Permits' } });
  assert.deepEqual(found([set, explorer(null)]), [{ rule: 'package-takes-no-settings', path: `${set.path}#/packages/@x~1explorer` }]);
});

test("a settingsSchema that names no document in the set is reported on the package", () => {
  const pkg = explorer('https://example.org/explorer/missing.yaml');
  assert.deepEqual(found([setWith(), pkg]), [{ rule: 'settings-schema-not-found', path: `${pkg.path}#/settingsSchema` }]);
});
