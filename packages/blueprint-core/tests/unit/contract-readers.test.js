/**
 * What `extract` reads out of the blueprint-authored contract types.
 *
 * Driven through the public entry point, because these replace loaders that
 * `blueprint-mock-server` called and the point is that a consumer gets the
 * same answer without a filesystem.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, extract, validate } from '../../src/index.js';
import { ownFiles } from '../helpers/own-files.js';

/** Write a contract set to a temp directory and load it. */
function setOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'core-readers-'));
  for (const [relativePath, content] of Object.entries(files)) {
    const full = join(dir, relativePath);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, yaml.dump(content));
  }
  return ownFiles(dir).map(load);
}

describe('extract(docs, "sla-types")', () => {
  test('reads the types each domain declares', () => {
    const docs = setOf({
      'workflow-sla-types.yaml': {
        $schema: 'sla-types-schema.yaml',
        domain: 'workflow',
        slaTypes: [{ id: 'review', hours: 24 }],
      },
    });

    assert.deepEqual(extract(docs, 'sla-types'), [
      { domain: 'workflow', slaTypes: [{ id: 'review', hours: 24 }], relativePath: 'workflow-sla-types.yaml' },
    ]);
  });

  test('skips a document declaring no slaTypes', () => {
    const docs = setOf({
      'workflow-sla-types.yaml': { $schema: 'sla-types-schema.yaml', domain: 'workflow' },
    });
    assert.deepEqual(extract(docs, 'sla-types'), []);
  });
});

describe('extract(docs, "metrics")', () => {
  test('reads the metrics each domain declares', () => {
    const docs = setOf({
      'workflow-metrics.yaml': {
        $schema: 'metrics-schema.yaml',
        domain: 'workflow',
        metrics: [{ id: 'tasksOpen', type: 'gauge' }],
      },
    });

    assert.deepEqual(extract(docs, 'metrics'), [
      { domain: 'workflow', metrics: [{ id: 'tasksOpen', type: 'gauge' }], relativePath: 'workflow-metrics.yaml' },
    ]);
  });
});

describe('extract(docs, "config")', () => {
  test('a catalog declares the resource it seeds; the envelope is not a catalog', () => {
    const docs = setOf({
      'intake-config.yaml': {
        $schema: 'config-schema.yaml',
        version: '2.0',
        domain: 'intake',
        'document-types': { resource: 'DocumentType', entries: [{ id: 'paystub' }] },
        somethingScalar: 'ignored',
        aBareList: [{ id: 'not a catalog' }],
      },
    });

    const [config] = extract(docs, 'config');
    assert.equal(config.domain, 'intake');
    assert.equal(config.version, '2.0');
    assert.deepEqual(Object.keys(config.catalogs), ['document-types']);
    assert.equal(config.catalogs['document-types'].resourceName, 'DocumentType');
    assert.deepEqual(config.catalogs['document-types'].entries, [{ id: 'paystub' }]);
  });

  test('a catalog reports the resource it seeds, found by name in its domain, not by its key', () => {
    const docs = setOf({
      'intake-openapi.yaml': {
        openapi: '3.1.0',
        info: { title: 'Intake', version: '1', 'x-domain': 'intake' },
        servers: [{ url: 'http://localhost:1080/intake' }],
        paths: {
          '/kinds-of-document': { get: { responses: {} } },
          '/kinds-of-document/{id}': {
            get: { responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/DocumentType' } } } } } },
          },
        },
        components: { schemas: { DocumentType: { type: 'object' } } },
      },
      'intake-config.yaml': {
        version: '1', domain: 'intake',
        'document-types': { resource: 'DocumentType', entries: [] },
        missing: { resource: 'NoSuchThing', entries: [] },
      },
    });

    const { catalogs } = extract(docs, 'config')[0];
    assert.equal(catalogs['document-types'].resource.path('collection'), '/kinds-of-document');
    assert.equal(catalogs['document-types'].api.relativePath, 'intake-openapi.yaml');
    assert.equal(catalogs.missing.resource, null);
  });

  test('a config schema is not a config', () => {
    // discover types `-config-schema.yaml` as `schema`, so the exclusion the
    // old loader did by filename comes for free.
    const docs = setOf({
      'intake-config-schema.yaml': { domain: 'intake', items: [{ id: 'x' }] },
    });
    assert.deepEqual(extract(docs, 'config'), []);
  });
});

describe('extract(docs, "state-machines")', () => {
  const machineDoc = {
    $schema: 'state-machine-schema.yaml',
    domain: 'intake',
    apiSpec: 'intake-openapi.yaml',
    machines: [
      { object: 'Application', states: ['draft'] },
      { object: 'Document', states: ['pending'] },
    ],
  };

  test('one entry per machine, each pointing at its own machine and the document', () => {
    const entries = extract(setOf({ 'intake-state-machine.yaml': machineDoc }), 'state-machines');

    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((e) => e.object), ['Application', 'Document']);
    assert.equal(entries[0].domain, 'intake');
    assert.equal(entries[0].apiSpec, 'intake-openapi.yaml');
    assert.deepEqual(entries[0].machine, { object: 'Application', states: ['draft'] });
    assert.equal(entries[0].stateMachine.domain, 'intake');
  });

  test('the older flat shape yields one entry whose machine is the document', () => {
    const entries = extract(
      setOf({
        'intake-state-machine.yaml': {
          $schema: 'state-machine-schema.yaml',
          domain: 'intake',
          object: 'Application',
          transitions: [{ from: 'draft', to: 'submitted' }],
        },
      }),
      'state-machines'
    );

    assert.equal(entries.length, 1);
    assert.equal(entries[0].object, 'Application');
    assert.equal(entries[0].machine, entries[0].stateMachine);
  });

  test('a machine with no object is skipped, not returned half-built', () => {
    const entries = extract(
      setOf({
        'intake-state-machine.yaml': {
          $schema: 'state-machine-schema.yaml',
          domain: 'intake',
          machines: [{ states: ['draft'] }, { object: 'Document' }],
        },
      }),
      'state-machines'
    );

    assert.deepEqual(entries.map((e) => e.object), ['Document']);
  });

  test('extends pulls in a library document — no machines, no domain', () => {
    const docs = setOf({
      'domains/platform/platform-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        guards: [{ id: 'callerIsCaseworker', condition: '"case_worker" in caller.roles' }],
        procedures: [{ id: 'notify', steps: [] }],
      },
      'domains/intake/intake-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        domain: 'intake',
        extends: '../platform/platform-state-machine.yaml',
        machines: [{ object: 'Application', states: ['draft'] }],
      },
    });

    const entries = extract(docs, 'state-machines');

    assert.equal(entries.length, 1, 'a library document yields no entry of its own');
    assert.deepEqual(entries[0].stateMachine._platformGuards, [
      { id: 'callerIsCaseworker', condition: '"case_worker" in caller.roles' },
    ]);
    assert.deepEqual(entries[0].stateMachine._platformProcedures, [{ id: 'notify', steps: [] }]);
  });

  test('extends resolves by its path, as a $ref does, so a file of the same name elsewhere is not it', () => {
    const docs = setOf({
      'base/domains/platform/platform-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        guards: [{ id: 'elsewhere' }],
      },
      'domains/platform/platform-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        guards: [{ id: 'g' }],
      },
      'domains/intake/intake-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        domain: 'intake',
        extends: '../platform/platform-state-machine.yaml',
        machines: [{ object: 'Application' }],
      },
    });

    assert.deepEqual(extract(docs, 'state-machines')[0].stateMachine._platformGuards, [{ id: 'g' }]);
  });

  test('an unresolvable extends is an error, not a machine missing its guards', () => {
    // Silence here is the worst option available: an engine treats a guard it
    // cannot find as satisfied, so a document that failed to inherit its guards
    // would pass every transition those guards were gating.
    const docs = setOf({
      'intake-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        domain: 'intake',
        extends: '../nowhere/absent-state-machine.yaml',
        machines: [{ object: 'Application' }],
      },
    });

    assert.throws(() => extract(docs, 'state-machines'), (err) => {
      assert.match(err.message, /no state machine is at that path/);
      assert.match(err.message, /treated as satisfied/);
      return true;
    });
  });

  test('an unresolvable action schema $ref is an error', () => {
    const docs = setOf({
      'intake-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        domain: 'intake',
        machines: [
          {
            object: 'Application',
            actions: [{ id: 'submit', schema: { request: { $ref: './gone.yaml#/$defs/Submit' } } }],
          },
        ],
      },
    });

    assert.throws(() => extract(docs, 'state-machines'), /names nothing in the contract set/);
  });

  test('a document declaring machines without a domain is reported by validate', () => {
    // The reader drops it either way — anything indexing by domain must. The
    // point is that validate now says so, instead of it surfacing later as a
    // missing endpoint.
    const docs = setOf({
      'intake-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        version: '1.0',
        machines: [{ object: 'Application' }],
      },
    });

    assert.deepEqual(extract(docs, 'state-machines'), [], 'the reader still skips it');
    assert.ok(
      validate(docs).results.flatMap((d) => d.errors ?? []).some((e) => /domain/.test(e.message)),
      'validate must report the missing domain'
    );
  });

  test('a library document needs no domain to be valid', () => {
    const docs = setOf({
      'platform-state-machine.yaml': {
        $schema: 'state-machine-schema.yaml',
        version: '1.0',
        guards: [{ id: 'g', condition: 'true' }],
      },
    });

    assert.ok(
      !validate(docs).results.flatMap((d) => d.errors ?? []).some((e) => /domain/.test(e.message)),
      'a document with no machines is a library and needs no domain'
    );
  });
});

describe('extract dispatch', () => {
  test('an unknown type names the ones that exist', () => {
    assert.throws(() => extract([], 'nonsense'), (err) => {
      assert.match(err.message, /unknown type "nonsense"/);
      for (const known of ['relationships', 'state-machines', 'sla-types', 'metrics', 'config']) {
        assert.ok(err.message.includes(known), `should list ${known}`);
      }
      return true;
    });
  });

  test('an empty set reads as empty rather than throwing', () => {
    for (const type of ['state-machines', 'sla-types', 'metrics', 'config']) {
      assert.deepEqual(extract([], type), [], type);
    }
  });
});

describe('extends on a library document', () => {
  test('an unresolvable extends is an error even on a document that yields no entry', () => {
    // The one kind of document whose whole purpose is to be referenced is also
    // the one this used to skip, because it resolved extends only for
    // documents that became entries.
    const dir = mkdtempSync(join(tmpdir(), 'core-readers-'));
    writeFileSync(
      join(dir, 'shared-state-machine.yaml'),
      yaml.dump({
        $schema: 'state-machine-schema.yaml',
        version: '1.0',
        extends: './absent-state-machine.yaml',
        guards: [{ id: 'g', condition: 'true' }],
      })
    );

    assert.throws(
      () => extract(ownFiles(dir).map(load), 'state-machines'),
      /no state machine is at that path/
    );
  });
});

describe('extract(docs, "registries")', () => {

  test('groups entries by the domain that owns each registry, then its type', () => {
    const docs = setOf({
      'registries/policies.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
        entries: {
          'snap-gross-income': { title: 'SNAP gross income limit' },
          'snap-net-income': { title: 'SNAP net income limit' },
        },
      },
      'registries/queues.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'workflow',
        type: 'taskQueues',
        entries: { intake: { title: 'Intake queue' } },
      },
    });

    const registries = extract(docs, 'registries');
    assert.deepEqual(Object.keys(registries).sort(), ['platform', 'workflow']);
    assert.equal(Object.keys(registries.platform.policies).length, 2);
    assert.equal(registries.platform.policies['snap-gross-income'].title, 'SNAP gross income limit');
    assert.equal(registries.workflow.taskQueues.intake.title, 'Intake queue');
  });

  test('combines entries declared across documents of a domain\'s type', () => {
    // How a system fills a list a package left open: a file of its own.
    const docs = setOf({
      'registries/a-policies.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
        entries: { onlyA: { title: 'a' } },
      },
      'registries/b-policies.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
        entries: { onlyB: { title: 'b' } },
      },
    });

    const { platform: { policies } } = extract(docs, 'registries');
    assert.deepEqual(Object.keys(policies).sort(), ['onlyA', 'onlyB']);
  });

  test('keeps two domains\' registries of one type apart', () => {
    const docs = setOf({
      'registries/communication-terms.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'communication',
        type: 'terms',
        entries: { utterance: { title: 'One thing said' } },
      },
      'registries/intake-terms.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'intake',
        type: 'terms',
        entries: { utterance: { title: 'Something different' } },
      },
    });

    const registries = extract(docs, 'registries');
    assert.equal(registries.communication.terms.utterance.title, 'One thing said');
    assert.equal(registries.intake.terms.utterance.title, 'Something different');
  });

  test('refuses an entry id two documents of a type define, naming both', () => {
    // Changing an existing entry is an overlay's job. A second file defining
    // the same id would replace the first without a word.
    const docs = setOf({
      'registries/a-policies.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
        entries: { shared: { title: 'from a' } },
      },
      'registries/b-policies.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
        entries: { shared: { title: 'from b' } },
      },
    });

    assert.throws(() => extract(docs, 'registries'),
      /"shared" of platform's "policies" is defined in both registries\/a-policies\.yaml and registries\/b-policies\.yaml/);
  });

  describe('skips what it cannot key', () => {
    const cases = [
      ['a registry with no type', { domain: 'platform', entries: { x: {} } }],
      ['a registry with an empty type', { domain: 'platform', type: '', entries: { x: {} } }],
      ['a registry with a non-string type', { domain: 'platform', type: 42, entries: { x: {} } }],
      ['a registry with no domain', { type: 'policies', entries: { x: {} } }],
    ];
    for (const [name, extra] of cases) {
      test(name, () => {
        const docs = setOf({
          'registries/odd.yaml': {
            $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
            ...extra,
          },
        });
        assert.deepEqual(extract(docs, 'registries'), {});
      });
    }
  });

  test('a registry declaring no entries contributes its type and nothing else', () => {
    const docs = setOf({
      'registries/empty.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/schemas/registry-schema.yaml',
        domain: 'platform',
        type: 'policies',
      },
    });
    assert.deepEqual(extract(docs, 'registries'), { platform: { policies: {} } });
  });

  test('an empty set reads as no registries', () => {
    assert.deepEqual(extract([], 'registries'), {});
  });
});
