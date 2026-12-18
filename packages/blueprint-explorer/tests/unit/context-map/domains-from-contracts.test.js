import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { domainsFromContracts, resolveConfig } from '../../../src/context-map/resolve-config.js';
import { renderContextMap } from '../../../src/context-map/render.js';

/** A loaded OpenAPI document, as `discover().map(load)` hands one over: its resources in its model. */
function openapi(domain, { paths = {}, resources = [], description, summary } = {}) {
  return {
    type: 'openapi',
    domain,
    content: { info: { 'x-domain': domain, ...(description ? { description } : {}), ...(summary ? { summary } : {}) }, paths },
    model: { resources: resources.map((name) => ({ name })) },
  };
}

describe('domainsFromContracts', () => {
  it('takes the domains from the contracts', () => {
    const docs = [openapi('intake'), openapi('eligibility')];
    const domains = domainsFromContracts(docs);

    assert.deepEqual(domains.map(d => d.id), ['eligibility', 'intake']);
  });

  it('hyphenates into the snake_case ids the diagram uses', () => {
    const domains = domainsFromContracts([openapi('case-management')]);

    assert.equal(domains[0].id, 'case_management');
    assert.equal(domains[0].label, 'Case Management');
  });

  it('calls a domain with no operations not-started, and one with them partial', () => {
    const docs = [
      openapi('communication'),
      openapi('intake', { paths: { '/applications': {} } }),
    ];
    const byId = Object.fromEntries(domainsFromContracts(docs).map(d => [d.id, d]));

    assert.equal(byId.communication.status, 'not-started');
    assert.equal(byId.intake.status, 'partial');
  });

  it('names the first three resources its APIs define as its entities, in their order', () => {
    const docs = [openapi('intake', { resources: ['Application', 'IncomeVerification', 'ApplicationIncome', 'Interview'] })];

    assert.deepEqual(domainsFromContracts(docs)[0].entities, ['Application', 'IncomeVerification', 'ApplicationIncome']);
  });

  it("describes a domain with its API's info.summary, OpenAPI's short description", () => {
    const docs = [openapi('intake', { summary: 'Applications.', description: 'Application intake and eligibility screening.' })];

    assert.equal(domainsFromContracts(docs)[0].description, 'Applications.');
  });

  it("or with the first sentence of its info.description, on one line, without code marks", () => {
    const docs = [openapi('platform', { description: 'The log of `publishEvent` calls,\nas CloudEvents 1.0 envelopes. It keeps a history.' })];

    assert.equal(domainsFromContracts(docs)[0].description, 'The log of publishEvent calls, as CloudEvents 1.0 envelopes.');
  });

  it('merges the domain across every document that declares it', () => {
    const docs = [
      openapi('platform', { paths: { '/events': {} }, resources: ['Event'] }),
      openapi('platform', { paths: { '/search': {} }, resources: ['SearchResult'] }),
    ];
    const [platform] = domainsFromContracts(docs);

    assert.deepEqual(platform.entities, ['Event', 'SearchResult']);
    assert.equal(platform.status, 'partial');
  });

  it('ignores documents that are not APIs', () => {
    const docs = [openapi('intake'), { type: 'asyncapi', domain: 'scheduling', content: {} }];

    assert.deepEqual(domainsFromContracts(docs).map(d => d.id), ['intake']);
  });
});

describe('resolveConfig', () => {
  /** An AsyncAPI document publishing one event, and a state machine in another domain listening for it. */
  const events = [
    {
      type: 'asyncapi', domain: 'intake', protocols: [],
      content: { info: { 'x-domain': 'intake' }, components: { messages: { Submitted: { name: 'intake.application.submitted' } } } },
    },
    {
      type: 'state-machine', domain: 'case-management',
      content: { domain: 'case-management', machines: [{ object: 'Case', on: [{ type: 'intake.application.submitted' }] }] },
      model: { machines: [{ object: 'Case', on: [{ type: 'intake.application.submitted' }] }], procedures: [] },
    },
  ];

  it("draws the contracts' events: each one's publisher and the other domains listening for it", () => {
    assert.deepEqual(resolveConfig([openapi('intake'), ...events], { name: 'Permits' }).events, [
      { name: 'intake.application.submitted', publisher: 'intake', subscribers: ['case_management'], status: 'implemented' },
    ]);
  });
});

describe('calls between domains', () => {
  it("draws each operation a state machine calls in another domain, from its call: steps", () => {
    const { apis } = resolveConfig(discover(buildDir).map(load), {});

    // The harness's intake interview asks decision support for suggestions, and expires them.
    assert.deepEqual(apis.filter((call) => call.domain === 'decision_support'), [
      { call: 'createSuggestion', domain: 'decision_support', callers: ['intake'] },
      { call: 'expireSuggestion', domain: 'decision_support', callers: ['intake'] },
    ]);
    // A call within its own domain is no arrow between domains.
    assert.ok(apis.every((call) => !call.callers.includes(call.domain)));
  });

  it("labels the arrow between the two domains on each one's map", () => {
    const out = mkdtempSync(join(tmpdir(), 'context-map-'));
    const log = console.error; console.error = () => {};
    try { renderContextMap(resolveConfig(discover(buildDir).map(load), {}), { title: 'Harness' }, out); } finally { console.error = log; }
    for (const page of ['domain_intake.html', 'domain_decision_support.html']) {
      assert.match(readFileSync(join(out, page), 'utf8'), /createSuggestion/, page);
    }
  });
});
