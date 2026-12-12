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
import { addressOf } from '../../../src/manifest.js';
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
  spec: { $schema: 'https://example.org/licensing/domains/licensing/config-schema.yaml', fee },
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
  test('is its URL, wherever the file sits', () => {
    assert.equal(addressOf(`${PERMITS}schemas/shared.yaml`, { $id: `${PERMITS}types/v1/shared.yaml` }), `${PERMITS}types/v1/shared.yaml`);
  });

  test('is resolved against where the file sits when it is relative', () => {
    assert.equal(addressOf(`${PERMITS}schemas/shared.yaml`, { $id: 'v1/shared.yaml' }), `${PERMITS}schemas/v1/shared.yaml`);
  });

  test('a file that declares none is known by its package\'s prefix and its path', () => {
    assert.equal(addressOf(`${PERMITS}schemas/shared.yaml`, { $defs: {} }), `${PERMITS}schemas/shared.yaml`);
  });

  test('gives a file outside a package no URL', () => {
    assert.equal(addressOf(null, { $id: 'https://example.org/anything.yaml' }), null);
  });
});

describe('two files with one URL', () => {
  const doc = (relativePath, url) => toDoc({ path: `/set/${relativePath}`, relativePath, url, type: 'schema', content: { $id: url, $defs: {} } });
  const messages = (docs) => validate(docs).results.flatMap((r) => r.errors).filter((e) => e.rule === 'duplicate-url').map((e) => e.message);

  test('is an error on each', () => {
    const url = `${PERMITS}types/v1/shared.yaml`;
    const message = `permits/a.yaml and permits/b.yaml both have the URL ${url}, so a $ref to it could mean either. Give one a different $id.`;
    assert.deepEqual(messages([doc('permits/a.yaml', url), doc('permits/b.yaml', url)]), [message, message]);
  });

  test('passes when the URLs differ', () => {
    assert.deepEqual(messages([doc('permits/a.yaml', `${PERMITS}a.yaml`), doc('permits/b.yaml', `${PERMITS}b.yaml`)]), []);
  });
});
