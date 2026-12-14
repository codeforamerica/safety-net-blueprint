/**
 * The package's public surface.
 *
 * Everything below goes through the entry point rather than reaching into a
 * module, because the point of these is to catch a change that breaks a
 * consumer — which is exactly what internal tests miss.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, generate, extract, build, resolve, validate } from '../../src/index.js';
import { release } from '../../src/browser.js';
import { ownFiles } from '../helpers/own-files.js';

/**
 * Write a contract set to a temp directory.
 *
 * @param {Record<string, object>} files - Relative path to document content
 * @returns {string} The directory
 */
function contractsIn(files) {
  const dir = mkdtempSync(join(tmpdir(), 'core-surface-'));
  for (const [relativePath, content] of Object.entries(files)) {
    const full = join(dir, relativePath);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, yaml.dump(content));
  }
  return dir;
}

const openapi = (extra = {}) => ({
  openapi: '3.1.0',
  info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake', ...extra.info },
  paths: { '/applications': { get: { responses: {} } } },
  ...extra,
});

describe('discover', () => {
  test('reports each file with its position, type and domain', () => {
    const dir = contractsIn({ 'domains/intake/intake-openapi.yaml': openapi() });
    try {
      const [file] = ownFiles(dir);
      assert.equal(file.relativePath, 'domains/intake/intake-openapi.yaml');
      assert.equal(file.type, 'openapi');
      assert.equal(file.domain, 'intake');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('reports no domain for a document that states none, wherever it sits', () => {
    // The folder and the Domain enum were once consulted for a document that
    // named no domain. Now only what it declares counts.
    const dir = contractsIn({
      'schemas/domain.yaml': { $schema: 'https://json-schema.org/draft/2020-12/schema', $defs: { Domain: { enum: ['intake'] } } },
      'domains/intake/intake-notes.yaml': { anything: true },
    });
    try {
      const found = ownFiles(dir).find((f) => f.relativePath === 'domains/intake/intake-notes.yaml');
      assert.equal(found.domain, null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('skips deprecated documents', () => {
    // Every caller filtered these out immediately; discover does it once.
    const dir = contractsIn({
      'a-openapi.yaml': openapi(),
      'b-openapi.yaml': openapi({ info: { 'x-status': 'deprecated' } }),
    });
    try {
      assert.deepEqual(ownFiles(dir).map((f) => f.relativePath), ['a-openapi.yaml']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('filters to one type', () => {
    const dir = contractsIn({
      'intake-openapi.yaml': openapi(),
      'intake-rules.yaml': { $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml', domain: 'intake', rulesets: {} },
    });
    try {
      assert.deepEqual(ownFiles(dir, 'rules').map((f) => f.type), ['rules']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('load', () => {
  test('ownFiles(dir).map(load) carries position and domain through', () => {
    const dir = contractsIn({ 'domains/intake/intake-openapi.yaml': openapi() });
    try {
      const [doc] = ownFiles(dir).map(load);
      assert.equal(doc.relativePath, 'domains/intake/intake-openapi.yaml');
      assert.equal(doc.domain, 'intake');
      assert.equal(doc.type, 'openapi');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a bare path has no position, but still reports the domain it states', () => {
    const dir = contractsIn({ 'intake-openapi.yaml': openapi() });
    try {
      const doc = load(join(dir, 'intake-openapi.yaml'));
      assert.equal(doc.relativePath, null);
      assert.equal(doc.domain, 'intake');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('refs names the schema each ref points at', () => {
    const dir = contractsIn({
      'intake-openapi.yaml': openapi({
        components: { schemas: { Application: { properties: { x: { $ref: '#/components/schemas/Member' } }, }, Member: { type: 'object' } } },
      }),
    });
    try {
      const doc = load(join(dir, 'intake-openapi.yaml'));
      assert.equal(doc.refs.find((r) => r.ref === '#/components/schemas/Member').name, 'Member');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("extract(docs, 'references') names the document an external ref points into, and what's there", () => {
    const dir = contractsIn({
      'domains/intake/intake-openapi.yaml': openapi({
        components: { schemas: { Application: { $ref: '../../common/shared.yaml#/$defs/Base' } } },
      }),
      'common/shared.yaml': { $defs: { Base: { type: 'object' } } },
    });
    try {
      const docs = ownFiles(dir).map(load);
      const spec = docs.find((d) => d.type === 'openapi');
      const shared = docs.find((d) => d.relativePath === 'common/shared.yaml');
      assert.deepEqual(extract(docs, 'references'), [
        { from: spec.path, ref: '../../common/shared.yaml#/$defs/Base', document: shared.path, resolved: true, target: { type: 'object' } },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("extract(docs, 'references') finds a canonical https ref by the URL a document in the set has, and none when it has none", () => {
    const dir = contractsIn({
      'intake-openapi.yaml': openapi({
        components: { schemas: { A: { $ref: 'https://blueprint.codeforamerica.org/core/x.yaml#/Y' } } },
      }),
    });
    try {
      const docs = ownFiles(dir).map(load);
      const [reference] = extract(docs, 'references');
      assert.deepEqual({ document: reference.document, resolved: reference.resolved }, { document: null, resolved: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  /**
   * A $ref is written relative to the document holding it. Only the full
   * relativePath used to be compared, so `./sibling.yaml` from a nested
   * directory matched nothing — the most natural form of a ref was the one
   * that did not work. Shared resolution, so it is tested here rather than
   * only through the rules compiler that surfaced it.
   */
  describe("extract(docs, 'references') resolves relative to the referring document", () => {
    const targetOf = (ref) => {
      const dir = contractsIn({
        'domains/intake/intake-openapi.yaml': openapi({ components: { schemas: { Ref: { $ref: ref } } } }),
        'domains/intake/intake-schemas.yaml': { $defs: { Member: { type: 'object', title: 'Member' } } },
        'common/shared.yaml': { $defs: { Base: { type: 'object', title: 'Base' } } },
      });
      try {
        const [reference] = extract(ownFiles(dir).map(load), 'references');
        return reference;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };

    test('a sibling ref', () => {
      assert.equal(targetOf('./intake-schemas.yaml#/$defs/Member').target.title, 'Member');
    });

    test('a sibling ref written without the leading ./', () => {
      assert.equal(targetOf('intake-schemas.yaml#/$defs/Member').target.title, 'Member');
    });

    test('a parent-relative ref still resolves', () => {
      assert.equal(targetOf('../../common/shared.yaml#/$defs/Base').target.title, 'Base');
    });

    test('a ref naming the full path still resolves', () => {
      assert.equal(targetOf('common/shared.yaml#/$defs/Base').target.title, 'Base');
    });

    test('an unresolvable ref is unresolved rather than throwing', () => {
      assert.deepEqual(
        [targetOf('./nowhere.yaml#/$defs/Member'), targetOf('./intake-schemas.yaml#/$defs/Missing')].map(({ resolved, target }) => ({ resolved, target })),
        [{ resolved: false, target: null }, { resolved: false, target: null }],
      );
    });

    test('a ref with no fragment names the whole document', () => {
      assert.deepEqual(targetOf('./intake-schemas.yaml').target, { $defs: { Member: { type: 'object', title: 'Member' } } });
    });
  });
});

describe('generate', () => {
  test('rejects an unknown artifact type by name', () => {
    assert.throws(() => generate([], 'nonsense'), /unknown artifact type "nonsense"/);
  });

  test('graph produces one compiled graph per ruleset, saying which', () => {
    const dir = contractsIn({
      'intake-rules.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml',
        domain: 'intake',
        rulesets: {
          expedited: {
            inputs: { household: { type: 'object', properties: { income: { type: 'number' } } } },
            outputs: { type: 'object', properties: { eligible: { type: 'boolean' } } },
            facts: [{ path: 'eligible', expression: 'household.income < 150', type: { type: 'boolean' } }],
          },
        },
      },
    });
    try {
      const [entry] = generate(ownFiles(dir).map(load), 'graph');
      assert.equal(entry.path, 'intake-expedited-graph.yaml');
      assert.equal(entry.graph.ruleset, 'expedited');
      assert.equal(entry.graph.domain, 'intake');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('examples group by the schema each record exemplifies, within its context', () => {
    // Prefixes nest: ApplicationMember1 must not also land under Application.
    // Grouping is by schema, not by collection — naming a collection is the
    // mock server's business, and core holding that rule too is what let the
    // two drift.
    const dir = contractsIn({
      'intake-openapi.yaml': {
        ...openapi(),
        paths: { '/applications': { get: {} }, '/application-members': { get: {} } },
        components: {
          schemas: { Application: { type: 'object' }, ApplicationMember: { type: 'object' } },
          examples: {
            Application1: { value: { id: 'a1' } },
            ApplicationMember1: { value: { id: 'm1' } },
          },
        },
      },
    });
    try {
      const grouped = extract(ownFiles(dir).map(load), 'examples');
      assert.deepEqual(grouped.intake.Application.map((r) => r.data.id), ['a1']);
      assert.deepEqual(grouped.intake.ApplicationMember.map((r) => r.data.id), ['m1']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('examples group by context first: each context gets its own mock data', () => {
    // A schema name is unique only within a context, so two contexts may each
    // have a Note, and each one's records fit its own.
    const notes = (domain) => ({
      openapi: '3.1.0',
      info: { title: domain, version: '1.0.0', 'x-domain': domain },
      paths: { '/notes': { get: {} } },
      components: { schemas: { Note: { type: 'object' } } },
    });
    const dir = contractsIn({
      'a-openapi.yaml': notes('a'),
      'b-openapi.yaml': notes('b'),
      'a-mock-data.yaml': { domain: 'a', NoteExample1: { id: 'a-note', text: 'Call back Tuesday' } },
      'b-mock-data.yaml': { domain: 'b', NoteExample1: { id: 'b-note', body: 'Missing pay stub' } },
    });
    try {
      const grouped = extract(ownFiles(dir).map(load), 'examples');
      assert.deepEqual(grouped.a.Note.map((r) => r.data.id), ['a-note']);
      assert.deepEqual(grouped.b.Note.map((r) => r.data.id), ['b-note']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('postman produces a collection with a folder per API', () => {
    const dir = contractsIn({ 'intake-openapi.yaml': openapi() });
    try {
      const collection = generate(ownFiles(dir).map(load), 'postman', { baseUrl: 'http://example.test' });
      assert.equal(collection.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
      assert.ok(Array.isArray(collection.item));
      assert.ok(collection.variable.some((v) => v.value === 'http://example.test'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('refuses a document that does not know where it sits', () => {
    // A generated artifact is positioned beside the document it comes from,
    // so a document loaded outside a set cannot be generated from.
    const dir = contractsIn({
      'intake-rules.yaml': { $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml', domain: 'intake', rulesets: {} },
    });
    try {
      const orphan = load(join(dir, 'intake-rules.yaml'));
      assert.throws(() => generate([orphan], 'graph'), /position within the contract set/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('extract', () => {
  test('rejects an unknown type by name', () => {
    assert.throws(() => extract([], 'nonsense'), /unknown type "nonsense"/);
  });

  test('relationships indexes endpoints by the artifact that generated them', () => {
    const dir = contractsIn({
      'intake-openapi.yaml': openapi({
        paths: {
          '/applications/{id}/submit': {
            post: { 'x-relationship': { type: 'state-machine-action', domain: 'intake', resource: 'Application', id: 'submit' } },
          },
        },
      }),
    });
    try {
      const index = extract(ownFiles(dir).map(load), 'relationships');
      assert.deepEqual(index.get('state-machine-action:intake:Application:submit'), {
        path: '/applications/{id}/submit',
        method: 'post',
        file: 'intake-openapi.yaml',
        domain: 'intake',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('skips field-level fk relationships', () => {
    const dir = contractsIn({
      'intake-openapi.yaml': openapi({
        paths: { '/applications': { get: { 'x-relationship': { type: 'fk', domain: 'intake', id: 'x' } } } },
      }),
    });
    try {
      assert.equal(extract(ownFiles(dir).map(load), 'relationships').size, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the pipeline end to end', () => {
  test('discover, build, release and validate compose over one contract set', () => {
    const dir = contractsIn({
      'domains/intake/intake-openapi.yaml': openapi(),
    });
    try {
      const docs = ownFiles(dir).map(load);
      const released = release(build(docs).docs, { envFile: 'INTAKE_URL=https://api.example.com/intake\n' });

      assert.deepEqual(released.docs[0].content.servers, [{ url: 'https://api.example.com/intake' }]);

      // The released document reports its own state, not the one it was
      // loaded with — the reason refs() and model() are methods.
      assert.equal(released.docs[0].refs.length, 0);

      assert.equal(typeof validate(released.docs).ok, 'boolean');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('resolve, build\'s deprecated former name, builds the same', () => {
    const dir = contractsIn({ 'domains/intake/intake-openapi.yaml': openapi({}) });
    try {
      const docs = ownFiles(dir).map(load);
      assert.deepEqual(resolve(docs).docs.map((doc) => doc.content), build(docs).docs.map((doc) => doc.content));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
