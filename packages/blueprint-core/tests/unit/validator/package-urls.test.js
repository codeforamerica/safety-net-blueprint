/**
 * Conformance checking across a $ref to another package's URL.
 *
 * A package's files are known by its URL prefix plus their path, and most of
 * them declare no $id: OpenAPI and AsyncAPI documents have none, and a
 * package's schemas needn't. The validator registers such a document under
 * the URL its package gives it, so a $ref to that URL resolves instead of
 * leaving the referring document unchecked.
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateSchemas } from '../../../src/validator/json-schema-validator.js';
import { load } from '../../../src/index.js';
import { toDoc } from '../../../src/doc.js';
import { validate } from '../../../src/validate.js';

const PERMITS = 'https://example.org/permits/';

/** A schema in another package, with no $id. */
const sharedSchema = {
  relativePath: 'permits/schemas/shared.yaml',
  url: `${PERMITS}schemas/shared.yaml`,
  spec: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: {
      Fee: {
        type: 'object',
        properties: { amount: { type: 'number' } },
        required: ['amount'],
        additionalProperties: false,
      },
    },
  },
};

/** A validation schema that refers to it by URL. */
const configSchema = {
  relativePath: 'domains/licensing/config-schema.yaml',
  spec: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://example.org/licensing/domains/licensing/config-schema.yaml',
    type: 'object',
    properties: { fee: { $ref: `${PERMITS}schemas/shared.yaml#/$defs/Fee` } },
    required: ['fee'],
  },
};

const configDoc = (fee) => ({
  relativePath: 'domains/licensing/config.yaml',
  spec: { $schema: 'config-schema.yaml', fee },
});

const resultFor = (specs) =>
  validateSchemas(specs).results.find((r) => r.relativePath === 'domains/licensing/config.yaml');

describe('a $ref to a package URL whose file has no $id', () => {
  test('resolves, so the document is checked', () => {
    const result = resultFor([sharedSchema, configSchema, configDoc({ amount: 25 })]);

    assert.equal(result.uncheckable, undefined, 'must not be reported unchecked');
    assert.equal(result.valid, true);
  });

  test('and a violation across the ref is an error', () => {
    const result = resultFor([sharedSchema, configSchema, configDoc({ amount: 'free' })]);

    assert.equal(result.uncheckable, undefined);
    assert.equal(result.valid, false);
  });

  test('without the URL the ref does not resolve', () => {
    // What happened before documents carried their URL.
    const { url, ...withoutUrl } = sharedSchema;
    const result = resultFor([withoutUrl, configSchema, configDoc({ amount: 25 })]);

    assert.ok(result.uncheckable, 'an unregistered URL must surface as unchecked');
  });

  test('a $id the file declares wins over its package URL', () => {
    const declared = { ...sharedSchema, spec: { ...sharedSchema.spec, $id: `${PERMITS}schemas/shared.yaml` }, url: `${PERMITS}elsewhere.yaml` };
    const result = resultFor([declared, configSchema, configDoc({ amount: 25 })]);

    assert.equal(result.valid, true);
  });
});

describe('load', () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'package-urls-'));
    writeFileSync(join(dir, 'shared.yaml'), '$defs: {}\n');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test('keeps the URL it is given', () => {
    const doc = load({ path: join(dir, 'shared.yaml'), relativePath: 'schemas/shared.yaml', url: `${PERMITS}schemas/shared.yaml` });
    assert.equal(doc.url, `${PERMITS}schemas/shared.yaml`);
  });

  test('a document outside a package has none', () => {
    assert.equal(load(join(dir, 'shared.yaml')).url, null);
  });
});

describe('a file\'s own $id', () => {
  const doc = ({ id, url }) => toDoc({
    path: '/set/permits/schemas/shared.yaml',
    relativePath: 'permits/schemas/shared.yaml',
    url,
    type: 'schema',
    content: { ...(id === undefined ? {} : { $id: id }), $defs: {} },
  });
  const messages = (d) => validate([d]).results.flatMap((r) => r.errors).filter((e) => e.rule === 'id-not-url').map((e) => e.message);

  test('passes when it is the file\'s URL, or the file declares none', () => {
    assert.deepEqual(messages(doc({ id: `${PERMITS}schemas/shared.yaml`, url: `${PERMITS}schemas/shared.yaml` })), []);
    assert.deepEqual(messages(doc({ id: undefined, url: `${PERMITS}schemas/shared.yaml` })), []);
  });

  test('is an error when it is any other URL', () => {
    assert.deepEqual(messages(doc({ id: `${PERMITS}elsewhere.yaml`, url: `${PERMITS}schemas/shared.yaml` })), [
      `$id ${PERMITS}elsewhere.yaml isn't the file's URL, ${PERMITS}schemas/shared.yaml: a package's file is known by its package's URL and its path.`,
    ]);
  });

  test('isn\'t checked outside a package', () => {
    assert.deepEqual(messages(doc({ id: 'https://example.org/anything.yaml', url: null })), []);
  });
});
