/**
 * What each contract type is, and how a document's identity is decided.
 *
 * This module answers three questions every other module depends on: what type
 * is this document, what domain does it belong to, and what is its filename.
 * It had no tests of its own — `detectType` was covered only incidentally
 * through `discover`, and `fileNameOf` arrived with #448 untested.
 *
 * All three are pure functions of a string and parsed content, which is what
 * lets `extract` and `generate` run in a browser (#448). A Node import here
 * would undo that, so the one import of `node:path` below is in the test, not
 * the module — it is the oracle `fileNameOf` is checked against.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { basename } from 'node:path';
import {
  detectType,
  extractDomain,
  extractCapability,
  CONTRACT_TYPES,
  requiresDomain,
  fileNameOf,
  stemOf,
  siblingPath,
  isAuthored,
  isDeprecated,
  protocolsOf,
} from '../../src/contract-types.js';
import { toDoc } from '../../src/doc.js';

describe('fileNameOf', () => {

  test('agrees with node:path basename across every path and suffix pairing', () => {
    // A differential test rather than a list of expectations: the function
    // exists only to be `basename` without importing it, so `basename` is the
    // specification. Written out because the corners are not obvious — a
    // trailing separator, a suffix that is the whole filename, a dotted name.
    const paths = [
      'domains/intake/intake-openapi.yaml', 'intake-openapi.yaml', '-openapi.yaml',
      '', 'a.yaml', './a.yaml', 'domains/intake/', 'domains/intake//',
      '/abs/path/x-mock-data.yaml', '.yaml', 'noslash', '../../common/shared.yaml',
      'a/b/c', 'a', '.', '..', 'deep/a/b/c-graph.yaml', 'name.with.dots.yaml',
    ];
    const suffixes = [
      undefined, '-openapi.yaml', '.yaml', 'a', '-graph.yaml', '.dots.yaml', 'zzz',
    ];

    const mismatches = [];
    for (const path of paths) {
      for (const suffix of suffixes) {
        const mine = suffix === undefined ? fileNameOf(path) : fileNameOf(path, suffix);
        const oracle = suffix === undefined ? basename(path) : basename(path, suffix);
        if (mine !== oracle) {
          mismatches.push(`basename(${JSON.stringify(path)}, ${JSON.stringify(suffix)}) → ` +
            `${JSON.stringify(oracle)} but fileNameOf gave ${JSON.stringify(mine)}`);
        }
      }
    }
    assert.deepStrictEqual(mismatches, []);
  });

  test('treats a backslash as a separator, which basename only does on Windows', () => {
    // Callers pass two kinds of string: a `relativePath` within the set, always
    // `/`-separated, and `doc.path` from `discover`, which is an OS path. This
    // handles both everywhere rather than being correct only on the platform
    // the tests happen to run on.
    assert.equal(fileNameOf('C:\\repo\\domains\\intake\\intake-openapi.yaml'), 'intake-openapi.yaml');
    assert.equal(fileNameOf('C:\\repo\\domains\\intake\\intake-openapi.yaml', '-openapi.yaml'), 'intake');
  });

  test('is not fooled by a non-string', () => {
    for (const value of [undefined, null, 42, {}]) {
      assert.equal(fileNameOf(value), '');
    }
  });
});

describe('detectType', () => {

  test('a json-schema.org meta-schema is a schema, whatever the filename says', () => {
    // Checked before the blueprint table so these are typed by what they
    // declare rather than falling through to the suffix.
    assert.equal(
      detectType('intake-metrics.yaml', { $schema: 'https://json-schema.org/draft/2020-12/schema' }),
      'schema'
    );
  });

  test('a blueprint $schema wins over the filename', () => {
    assert.equal(
      detectType('anything.yaml', { $schema: 'https://blueprint.codeforamerica.org/core/schemas/rules-schema.yaml' }),
      'rules'
    );
  });

  test("any other schema named by URL is a package's own type, custom", () => {
    assert.equal(
      detectType('interview-helper.yaml', { $schema: 'https://example.org/assistant/assistant-profile-schema.yaml' }),
      'custom'
    );
  });

  test("a package's schema named like one of the framework's is the package's, at the framework's prefix only the framework's", () => {
    const CORE = 'https://blueprint.codeforamerica.org/core/';
    assert.equal(detectType('kinds.yaml', { $schema: 'https://example.org/permits/schemas/registry-schema.yaml' }, CORE), 'custom');
    assert.equal(detectType('kinds.yaml', { $schema: `${CORE}schemas/registry-schema.yaml` }, CORE), 'registry');
  });

  describe('version fields identify the standards-defined types', () => {
    const cases = [
      ['openapi', { openapi: '3.1.0' }],
      ['asyncapi', { asyncapi: '3.0.0' }],
      ['overlay', { overlay: '1.0.0' }],
    ];
    for (const [expected, content] of cases) {
      test(expected, () => assert.equal(detectType('no-convention.yaml', content), expected));
    }
  });

  test('an overlay is one type whether it carries actions, config, or both', () => {
    // Which of the two an overlay happens to declare is a property of the
    // document, not a different kind of document.
    assert.equal(detectType('x.yaml', { overlay: '1.0.0', actions: [] }), 'overlay');
    assert.equal(detectType('x.yaml', { overlay: '1.0.0', config: {} }), 'overlay');
    assert.equal(detectType('x.yaml', { overlay: '1.0.0', actions: [], config: {} }), 'overlay');
  });

  describe('the filename suffix decides when content carries no marker', () => {
    const cases = [
      ['intake-openapi.yaml', 'openapi'],
      ['intake-state-machine.yaml', 'state-machine'],
      ['eligibility-rules.yaml', 'rules'],
      ['eligibility-rules-examples.yaml', 'rules-examples'],
      ['eligibility-x-graph.yaml', 'graph'],
      ['intake-compositions.yaml', 'compositions'],
      ['intake-annotations.yaml', 'annotations'],
      ['intake-annotations-docs.yaml', 'annotations'],
      ['intake-sla-types.yaml', 'sla-types'],
      ['intake-metrics.yaml', 'metrics'],
      ['intake-mock-data.yaml', 'mock-data'],
      ['intake-config.yaml', 'config'],
      ['common-schema.yaml', 'schema'],
    ];
    for (const [filename, expected] of cases) {
      test(`${filename} → ${expected}`, () => assert.equal(detectType(filename, {}), expected));
    }
  });

  test('-rules-examples.yaml is not read as -examples.yaml', () => {
    // Suffix matching is first-match-wins over an ordered list, so a new
    // suffix that another filename also ends with would silently retype
    // existing documents. This is the pairing that would do it.
    assert.equal(detectType('eligibility-rules-examples.yaml', {}), 'rules-examples');
  });

  test('a bare map of component objects is a component library', () => {
    // No version field, no $schema, no $id — checked last, so it can only
    // reclassify what would otherwise be unknown.
    assert.equal(
      detectType('parameters.yaml', { LimitParam: { in: 'query' }, SortParam: { in: 'query' } }),
      'components'
    );
  });

  describe('is not a component library', () => {
    const cases = [
      ['an empty map', {}],
      ['an array', []],
      ['a map with a scalar value', { a: { in: 'query' }, b: 'scalar' }],
      ['a map with an array value', { a: { in: 'query' }, b: [] }],
      ['something declaring $id', { $id: 'x', a: {} }],
      ['nothing at all', undefined],
    ];
    for (const [name, content] of cases) {
      test(name, () => assert.equal(detectType('no-convention.yaml', content), 'unknown'));
    }
  });
});

describe('extractDomain', () => {

  test('what the content declares', () => {
    assert.equal(extractDomain({ info: { 'x-domain': 'eligibility' } }), 'eligibility');
    assert.equal(extractDomain({ domain: 'eligibility' }), 'eligibility');
  });

  test('x-domain on info wins over a top-level domain', () => {
    assert.equal(extractDomain({ info: { 'x-domain': 'intake' }, domain: 'eligibility' }), 'intake');
  });

  test('nothing declared is no domain — never a guess from where the file sits', () => {
    // The folder, the filename prefix and the Domain enum used to be consulted
    // in turn. Each guess could differ between two files of one domain, which
    // split it, and none could tell a domain's second file from a shared one.
    // A file that belongs to a domain now says so; validation refuses one that
    // does not.
    for (const content of [{}, null, undefined, { info: {} }]) {
      assert.equal(extractDomain(content), null);
    }
  });
});

describe('extractCapability', () => {
  test('what the content declares, the way a domain is declared', () => {
    assert.equal(extractCapability({ info: { 'x-capability': 'transcripts' } }), 'transcripts');
    assert.equal(extractCapability({ capability: 'transcripts' }), 'transcripts');
  });

  test('nothing declared is no capability: the file comes with every set', () => {
    for (const content of [{}, null, undefined, { info: {} }, { domain: 'communication' }]) {
      assert.equal(extractCapability(content), null);
    }
  });
});

describe('requiresDomain', () => {

  test('every type says whether it declares a domain', () => {
    for (const [type, def] of Object.entries(CONTRACT_TYPES)) {
      assert.ok(['required', 'optional', 'none'].includes(def.domain), type);
    }
  });

  test('a type that always belongs to one domain', () => {
    for (const type of ['openapi', 'asyncapi', 'rules', 'compositions', 'mock-data', 'registry', 'config']) {
      assert.equal(requiresDomain({ type, content: {} }), true, type);
    }
  });

  test('a type that may be shared, or never belongs to one', () => {
    for (const type of ['schema', 'components', 'overlay']) {
      assert.equal(requiresDomain({ type, content: {} }), false, type);
    }
  });

  test('a state machine with machines belongs to a domain; a library of shared guards does not', () => {
    assert.equal(requiresDomain({ type: 'state-machine', content: { machines: [{ object: 'Application' }] } }), true);
    assert.equal(requiresDomain({ type: 'state-machine', content: { guards: [] } }), false);
  });
});

describe('stemOf and siblingPath', () => {

  test('round-trip through a type that has a suffix', () => {
    const stem = stemOf('domains/intake/intake-compositions.yaml', 'compositions');
    assert.equal(stem, 'domains/intake/intake');
    assert.equal(siblingPath(stem, 'openapi'), 'domains/intake/intake-openapi.yaml');
  });

  test('null when the path does not carry the type it is asked about', () => {
    assert.equal(stemOf('domains/intake/intake-openapi.yaml', 'compositions'), null);
  });

  test('null for a type with no filename convention', () => {
    // `registry` is identified by its $schema, not a suffix — core knows the
    // format, not which registry types exist.
    assert.equal(siblingPath('domains/intake/intake', 'registry'), null);
  });
});

describe('isAuthored and isDeprecated', () => {

  test('states author these by hand, so an overlay extends them', () => {
    for (const type of ['state-machine', 'rules', 'compositions', 'annotations', 'sla-types', 'metrics']) {
      assert.equal(isAuthored(type), true, `${type} should be authored`);
    }
  });

  test('generated and standards-defined types are not authored', () => {
    for (const type of ['openapi', 'graph', 'mock-data', 'components', 'unknown']) {
      assert.equal(isAuthored(type), false, `${type} should not be authored`);
    }
  });

  test('a retired spec is deprecated by what its info block says', () => {
    assert.equal(isDeprecated({ info: { 'x-status': 'deprecated' } }), true);
    assert.equal(isDeprecated({ info: { 'x-status': 'active' } }), false);
    assert.equal(isDeprecated({}), false);
    assert.equal(isDeprecated(undefined), false);
  });
});

describe('a document\'s API', () => {
  test('is its domain\'s, whatever its file is named', () => {
    const api = toDoc({ relativePath: 'domains/intake/intake-rules-openapi.yaml', type: 'openapi', content: { info: { 'x-domain': 'intake' } } });
    assert.equal(api.domain, 'intake');
    assert.equal(api.api, null);
  });
  test('is one of its own in its domain when it declares x-api', () => {
    const api = toDoc({ relativePath: 'domains/communication/sessions-openapi.yaml', type: 'openapi', content: { info: { 'x-domain': 'communication', 'x-api': 'transcription-sessions' } } });
    assert.equal(api.api, 'transcription-sessions');
  });
});

describe('protocolsOf', () => {
  test('an OpenAPI document is reached over http', () => {
    assert.deepEqual(protocolsOf('openapi', {}), ['http']);
  });
  test('an AsyncAPI document over what its servers declare, a secure variant read as the plain one', () => {
    const socket = { servers: { production: { host: '{host}', protocol: 'wss' }, local: { host: 'localhost:1080', protocol: 'ws' } } };
    assert.deepEqual(protocolsOf('asyncapi', socket), ['ws']);
  });
  test('an events AsyncAPI document, with no servers, over none: the event bus carries it', () => {
    assert.deepEqual(protocolsOf('asyncapi', { channels: {} }), []);
  });
  test('a document whose servers speak more than one protocol lists each', () => {
    const mixed = { servers: { socket: { protocol: 'wss' }, broker: { protocol: 'kafka' }, local: { protocol: 'ws' } } };
    assert.deepEqual(protocolsOf('asyncapi', mixed), ['kafka', 'ws']);
  });
  test('a Doc carries them as protocols, and every other type has none', () => {
    const machine = toDoc({ relativePath: 'domains/intake/intake-state-machine.yaml', type: 'state-machine', content: { domain: 'intake' } });
    const api = toDoc({ relativePath: 'domains/intake/intake-openapi.yaml', type: 'openapi', content: { info: { 'x-domain': 'intake' } } });
    assert.deepEqual(api.protocols, ['http']);
    assert.deepEqual(machine.protocols, []);
  });
});

describe('doc.adapter', () => {
  test('is true for an OpenAPI or AsyncAPI document whose root says x-relationship type external, and false otherwise', async () => {
    const { toDoc } = await import('../../src/doc.js');
    const adapter = toDoc({ relativePath: 'domains/x/x-adapter-openapi.yaml', type: 'openapi', content: { 'x-relationship': { type: 'external' }, info: {} } });
    const api = toDoc({ relativePath: 'domains/x/x-openapi.yaml', type: 'openapi', content: { info: {} } });
    const socket = toDoc({ relativePath: 'domains/x/x-socket-asyncapi.yaml', type: 'asyncapi', content: { 'x-relationship': { type: 'external' } } });
    const rules = toDoc({ relativePath: 'domains/x/x-rules.yaml', type: 'rules', content: { 'x-relationship': { type: 'external' } } });
    assert.deepEqual([adapter.adapter, api.adapter, socket.adapter, rules.adapter], [true, false, true, false]);
  });
});
