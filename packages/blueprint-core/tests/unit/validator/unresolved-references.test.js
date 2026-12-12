/**
 * References that name something not in the contract set.
 *
 * Three rules, one idea: a contract that names another document, schema or
 * definition by name is making a claim, and an unresolvable claim is a broken
 * contract rather than a degraded one. Each of these had a way of going
 * unnoticed:
 *
 *   unresolved-fragment-ref          existed, untested
 *   unresolved-external-ref          did not exist — 56 refs across eight
 *                                    AsyncAPI documents named files that were
 *                                    not there, because no pass ever followed
 *                                    a ref in an AsyncAPI file
 *   unresolved-relationship-resource existed only as a `resolve` warning, which
 *                                    is how the five in #447 survived
 *
 * Findings are filtered by rule rather than asserted through `ok`, so an
 * unrelated error in a fixture cannot make one of these look present.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, validate } from '../../../src/index.js';
import { ownFiles } from '../../helpers/own-files.js';

function setOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'core-unresolved-'));
  for (const [relativePath, content] of Object.entries(files)) {
    const full = join(dir, relativePath);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, yaml.dump(content));
  }
  return ownFiles(dir).map(load);
}

/** Findings of one rule across the whole set. */
function findings(docs, rule) {
  return validate(docs).results.flatMap((r) => (r.errors ?? []).filter((e) => e.rule === rule));
}

const spec = (extra = {}) => ({
  openapi: '3.1.0',
  info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
  paths: {},
  ...extra,
});

describe('unresolved-external-ref', () => {
  test('a ref naming a document in the set resolves', () => {
    const docs = setOf({
      'domains/intake/shared.yaml': { $defs: { Member: { type: 'object' } } },
      'domains/intake/intake-openapi.yaml': spec({
        components: { schemas: { Application: { $ref: './shared.yaml#/$defs/Member' } } },
      }),
    });

    assert.deepEqual(findings(docs, 'unresolved-external-ref'), []);
  });

  test('a ref naming a document not in the set is an error', () => {
    const docs = setOf({
      'domains/intake/intake-openapi.yaml': spec({
        components: { schemas: { Application: { $ref: './absent.yaml#/$defs/Member' } } },
      }),
    });

    const found = findings(docs, 'unresolved-external-ref');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /names no document in the contract set/);
  });

  test('a ref naming a document in the set with nothing at its pointer says which part is missing', () => {
    const docs = setOf({
      'domains/intake/shared.yaml': { $defs: { Member: { type: 'object' } } },
      'domains/intake/intake-openapi.yaml': spec({
        components: { schemas: { Application: { $ref: './shared.yaml#/$defs/Membr' } } },
      }),
    });

    const [found] = findings(docs, 'unresolved-external-ref');
    assert.match(found.message, /names \.\/shared\.yaml, which has nothing at #\/\$defs\/Membr/);
  });

  test('a path missing a directory segment is an error — the shape of the 56', () => {
    // `../../schemas/events.yaml` where the file is at `base/schemas/events.yaml`.
    const docs = setOf({
      'base/schemas/events.yaml': { $defs: { Event: { type: 'object' } } },
      'domains/intake/intake-asyncapi.yaml': {
        asyncapi: '3.0.0',
        info: { title: 'Intake events', version: '1.0.0' },
        channels: { thing: { messages: { m: { $ref: '../../schemas/events.yaml#/$defs/Event' } } } },
      },
    });

    assert.equal(findings(docs, 'unresolved-external-ref').length, 1);
  });

  test('the same ref with the segment present resolves', () => {
    const docs = setOf({
      'base/schemas/events.yaml': { $defs: { Event: { type: 'object' } } },
      'domains/intake/intake-asyncapi.yaml': {
        asyncapi: '3.0.0',
        info: { title: 'Intake events', version: '1.0.0' },
        channels: { thing: { messages: { m: { $ref: '../../base/schemas/events.yaml#/$defs/Event' } } } },
      },
    });

    assert.deepEqual(findings(docs, 'unresolved-external-ref'), []);
  });

  /** An AsyncAPI document whose one message is a $ref to `ref`. */
  const messageRef = (ref) => ({
    asyncapi: '3.0.0',
    info: { title: 'Intake events', version: '1.0.0' },
    channels: { thing: { messages: { m: { $ref: ref } } } },
  });
  /** The messages about intake's own refs; the framework's files have findings of their own when not built. */
  const intakeRefErrors = (docs) => validate(docs).results
    .filter((r) => r.path.endsWith('intake-asyncapi.yaml'))
    .flatMap((r) => r.errors.filter((e) => e.rule === 'unresolved-external-ref').map((e) => e.message));
  /** The set with the framework's files, which a URL to it names. */
  const withFramework = (files) => {
    const dir = mkdtempSync(join(tmpdir(), 'core-unresolved-'));
    for (const [relativePath, content] of Object.entries(files)) {
      mkdirSync(join(dir, relativePath, '..'), { recursive: true });
      writeFileSync(join(dir, relativePath), yaml.dump(content));
    }
    return discover(dir).map(load);
  };

  test("a URL resolves to the file its package gives that URL, here the framework's", () => {
    const docs = withFramework({
      'domains/intake/intake-asyncapi.yaml': messageRef('https://blueprint.codeforamerica.org/core/schemas/events.yaml#/$defs/Event'),
    });
    assert.deepEqual(intakeRefErrors(docs), []);
  });

  test("a URL resolves to the schema in the set with that $id, as JSON Schema's does", () => {
    const docs = setOf({
      'domains/intake/intake-asyncapi.yaml': messageRef('https://example.org/intake/shared.yaml#/$defs/Thing'),
      'domains/intake/shared.yaml': { $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'https://example.org/intake/shared.yaml', $defs: { Thing: { type: 'object' } } },
    });
    assert.deepEqual(intakeRefErrors(docs), []);
  });

  test('a URL no file in the set has is an error, as a package that isn\'t there', () => {
    const docs = setOf({
      'domains/intake/intake-asyncapi.yaml': messageRef('https://example.org/documents/schemas/document.yaml#/Document'),
    });
    assert.deepEqual(intakeRefErrors(docs), [
      '$ref "https://example.org/documents/schemas/document.yaml#/Document" names no file in the contract set or the packages it uses.',
    ]);
  });

  describe("a package file's $id is its URL, wherever the file sits", () => {
    /** A set whose blueprint.yaml gives its files a URL, with intake's events referring to `ref`. */
    const packageSet = (ref) => {
      const dir = mkdtempSync(join(tmpdir(), 'core-unresolved-'));
      const files = {
        'package.json': { name: 'set', version: '1.0.0' },
        'blueprint.yaml': { sources: ['contracts'], url: 'https://example.org/set/' },
        'contracts/schemas/thing-schema.yaml': {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.org/set/types/v1/thing-schema.yaml',
          $defs: { Thing: { type: 'object' } },
        },
        'contracts/domains/intake/intake-asyncapi.yaml': messageRef(ref),
      };
      for (const [relativePath, content] of Object.entries(files)) {
        mkdirSync(join(dir, relativePath, '..'), { recursive: true });
        writeFileSync(join(dir, relativePath), relativePath.endsWith('.json') ? JSON.stringify(content) : yaml.dump(content));
      }
      return discover(join(dir, 'blueprint.yaml')).map(load);
    };

    test('a $ref to the $id resolves', () => {
      assert.deepEqual(intakeRefErrors(packageSet('https://example.org/set/types/v1/thing-schema.yaml#/$defs/Thing')), []);
    });

    test('a $ref to where the file sits is an error, since a file has one URL', () => {
      assert.deepEqual(intakeRefErrors(packageSet('https://example.org/set/schemas/thing-schema.yaml#/$defs/Thing')), [
        '$ref "https://example.org/set/schemas/thing-schema.yaml#/$defs/Thing" names no file in the contract set or the packages it uses.',
      ]);
    });
  });

  test("a ruleset's input naming a schema no file has is an error, as any $ref is", () => {
    const docs = withFramework({
      'domains/intake/intake-rules.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/rules-schema.yaml',
        domain: 'intake',
        rulesets: { screening: { inputs: { person: { $ref: 'https://example.org/schemas/person.yaml' } }, outputs: {}, facts: [] } },
      },
    });
    const messages = validate(docs).results
      .filter((r) => r.path.endsWith('intake-rules.yaml'))
      .flatMap((r) => r.errors.filter((e) => e.rule === 'unresolved-external-ref').map((e) => e.message));
    assert.deepEqual(messages, ['$ref "https://example.org/schemas/person.yaml" names no file in the contract set or the packages it uses.']);
  });

  test("a URL under the framework's old prefix is an error naming the new one", () => {
    const docs = withFramework({
      'domains/intake/intake-asyncapi.yaml': messageRef('https://blueprint.codeforamerica.org/base/schemas/events.yaml#/$defs/Event'),
    });
    assert.deepEqual(intakeRefErrors(docs), [
      '$ref "https://blueprint.codeforamerica.org/base/schemas/events.yaml#/$defs/Event" uses the framework\'s old URL. ' +
        'Its files are now under https://blueprint.codeforamerica.org/core/: use "https://blueprint.codeforamerica.org/core/schemas/events.yaml#/$defs/Event".',
    ]);
  });

  test('a URL to a file with nothing at the part after # is an error', () => {
    const docs = withFramework({
      'domains/intake/intake-asyncapi.yaml': messageRef('https://blueprint.codeforamerica.org/core/schemas/events.yaml#/$defs/Missing'),
    });
    assert.deepEqual(intakeRefErrors(docs), [
      '$ref "https://blueprint.codeforamerica.org/core/schemas/events.yaml#/$defs/Missing" names https://blueprint.codeforamerica.org/core/schemas/events.yaml, which has nothing at #/$defs/Missing.',
    ]);
  });

  test('an overlay is exempt — it references its target by design', () => {
    const docs = setOf({
      'overlays/thing-overlay.yaml': {
        overlay: '1.0.0',
        info: { title: 'Thing', version: '1.0.0' },
        actions: [{ target: '$.components.schemas', update: { X: { $ref: './absent.yaml#/$defs/Y' } } }],
      },
    });

    assert.deepEqual(findings(docs, 'unresolved-external-ref'), []);
  });
});

describe('unresolved-relationship-resource', () => {
  const withRelationship = (resource) =>
    setOf({
      'domains/intake/intake-openapi.yaml': spec({
        components: {
          schemas: {
            Application: {
              type: 'object',
              properties: { memberId: { type: 'string', 'x-relationship': { resource } } },
            },
            Member: { type: 'object' },
          },
        },
      }),
    });

  test('a resource naming a schema in the set resolves', () => {
    assert.deepEqual(findings(withRelationship('Member'), 'unresolved-relationship-resource'), []);
  });

  test('a resource naming no schema is an error', () => {
    const found = findings(withRelationship('Absent'), 'unresolved-relationship-resource');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /names no schema in intake,/);
  });

  test('a domain/collection path is an error — the shape of #447', () => {
    const found = findings(withRelationship('intake/members'), 'unresolved-relationship-resource');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /PascalCase/);
  });

  test('reserved values name no schema by definition and are not errors', () => {
    for (const reserved of ['External', 'Polymorphic']) {
      assert.deepEqual(
        findings(withRelationship(reserved), 'unresolved-relationship-resource'),
        [],
        reserved
      );
    }
  });
});

describe('id-without-relationship', () => {
  const withField = (field, file = 'domains/intake/intake-openapi.yaml') =>
    setOf({
      [file]: spec({
        components: {
          schemas: {
            Income: { type: 'object', properties: { memberId: { type: 'string', ...field } } },
            Member: { type: 'object' },
          },
        },
      }),
    });

  test('a writable uuid id with no relationship is an error', () => {
    const found = findings(withField({ format: 'uuid' }), 'id-without-relationship');
    assert.equal(found.length, 1);
    assert.match(found[0].message, /"memberId" holds a uuid but declares no x-relationship/);
  });

  test('the same id declaring what it points at is not', () => {
    const field = { format: 'uuid', 'x-relationship': { resource: 'Member' } };
    assert.deepEqual(findings(withField(field), 'id-without-relationship'), []);
  });

  test('an id that is not a uuid points outside the set and is not checked — a Medicare number, a timer key', () => {
    assert.deepEqual(findings(withField({}), 'id-without-relationship'), []);
  });

  test('an id nobody writes is not checked', () => {
    for (const field of [{ format: 'uuid', readOnly: true }, { format: 'uuid', 'x-derived': 'object.id' }]) {
      assert.deepEqual(findings(withField(field), 'id-without-relationship'), [], JSON.stringify(field));
    }
  });

  test('an id inside an example is data, not a field', () => {
    const docs = setOf({
      'domains/intake/intake-openapi.yaml': spec({
        components: {
          schemas: {
            Income: {
              type: 'object',
              examples: [{ properties: { memberId: { format: 'uuid' } } }],
            },
          },
        },
      }),
    });
    assert.deepEqual(findings(docs, 'id-without-relationship'), []);
  });
});

describe('unresolved-fragment-ref', () => {
  test('a same-document ref pointing nowhere is an error', () => {
    const docs = setOf({
      'domains/intake/intake-openapi.yaml': spec({
        components: { schemas: { Application: { $ref: '#/components/schemas/Absent' } } },
      }),
    });

    assert.equal(findings(docs, 'unresolved-fragment-ref').length, 1);
  });

  test('a same-document ref that resolves is not', () => {
    const docs = setOf({
      'domains/intake/intake-openapi.yaml': spec({
        components: { schemas: { Application: { $ref: '#/components/schemas/Member' }, Member: { type: 'object' } } },
      }),
    });

    assert.deepEqual(findings(docs, 'unresolved-fragment-ref'), []);
  });

  // A receive operation's message is named under its channel, and the channel
  // is a reference to the document that sends the event.
  const receiving = (messagePointer) => ({
    asyncapi: '3.0.0',
    info: { title: 'Workflow events', version: '1.0.0', 'x-domain': 'workflow' },
    channels: { 'intake.application.submitted': { $ref: '../intake/intake-asyncapi.yaml#/channels/intake.application.submitted' } },
    operations: {
      receiveIntakeApplicationSubmitted: {
        action: 'receive',
        channel: { $ref: '#/channels/intake.application.submitted' },
        messages: [{ $ref: messagePointer }],
      },
    },
  });

  test('a pointer that passes through a reference to another document is that document\'s to check, not an error', () => {
    const docs = setOf({
      'domains/workflow/workflow-asyncapi.yaml': receiving('#/channels/intake.application.submitted/messages/IntakeApplicationSubmitted'),
    });

    assert.deepEqual(findings(docs, 'unresolved-fragment-ref'), []);
  });

  test('a pointer that goes wrong before reaching a reference is still an error', () => {
    const docs = setOf({
      'domains/workflow/workflow-asyncapi.yaml': receiving('#/channels/intake.application.withdrawn/messages/IntakeApplicationWithdrawn'),
    });

    assert.equal(findings(docs, 'unresolved-fragment-ref').length, 1);
  });
});
