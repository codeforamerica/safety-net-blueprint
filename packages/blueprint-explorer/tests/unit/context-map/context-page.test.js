import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contextPages } from '../../../src/context-map/context-page.js';

/** The overviews of these domains, which exchange these events, from these documents. */
const pages = (domains, events = [], docs = []) => contextPages({ docs, config: { name: 'Test' }, mapConfig: { domains, events, apis: [] } });

/** A loaded OpenAPI document of a domain. */
const openapi = (domain, info, relativePath = `${domain}-openapi.yaml`) => ({ type: 'openapi', domain, relativePath, content: { info: { 'x-domain': domain, ...info } } });

describe('contextPages', () => {
  it("describes the context with its API's description", () => {
    const html = pages([{ id: 'intake', label: 'Intake' }], [], [openapi('intake', { title: 'Intake API', description: 'Application intake and screening.' })]).get('intake');

    assert.match(html, /<section id="about"[^>]*>[\s\S]*Application intake and screening\./);
  });

  it("titles each API's description when the context has several", () => {
    const docs = [
      openapi('communication', { title: 'Transcripts', description: 'The written record.' }, 'communication-transcripts-openapi.yaml'),
      openapi('communication', { title: 'Transcription sessions', description: 'The connection.' }, 'communication-transcription-sessions-openapi.yaml'),
    ];
    const html = pages([{ id: 'communication', label: 'Communication' }], [], docs).get('communication');

    assert.match(html, />Transcripts<\/h3>[\s\S]*The written record\.[\s\S]*>Transcription sessions<\/h3>[\s\S]*The connection\./);
  });

  it('lists the files the context is made from', () => {
    const html = pages([{ id: 'intake', label: 'Intake' }], [], [openapi('intake', { title: 'Intake API' })]).get('intake');

    assert.match(html, /<h2>Made from<\/h2>[\s\S]*API spec: <code>intake-openapi\.yaml<\/code>/);
  });

  it('draws the contexts it exchanges calls and events with, each linking to its own', () => {
    const domains = [{ id: 'intake', label: 'Intake' }, { id: 'eligibility', label: 'Eligibility' }];
    const html = pages(domains, [{ name: 'intake.application.submitted', publisher: 'intake', subscribers: ['eligibility'] }]).get('intake');

    assert.match(html, /intake\.application\.submitted/);
    assert.match(html, /<a href="domain_eligibility\.html">/);
  });

  it('says when a context exchanges no calls, events or references with another, and shares no kernel', () => {
    const html = pages([{ id: 'communication', label: 'Communication' }, { id: 'intake', label: 'Intake' }]).get('communication');

    assert.match(html, /Communication exchanges no calls, events or references with another context, and shares no kernel\./);
  });

  it('has no relationships when it is the only context', () => {
    const html = pages([{ id: 'communication', label: 'Communication' }]).get('communication');

    assert.doesNotMatch(html, /Relationships/);
  });

  it("leaves out the APIs a generator made and adapters, and lists the records it holds, linking to the data dictionary's", () => {
    const contentDir = mkdtempSync(join(tmpdir(), 'overview-'));
    mkdirSync(join(contentDir, 'data-dictionaries'));
    writeFileSync(join(contentDir, 'data-dictionaries', 'intake-field-inventory.yaml'), '# ── Application ──────\napplication.id: { type: uuid }\n');
    const repository = { url: 'https://github.com/example/intake', path: 'intake-openapi.yaml' };
    const docs = [
      { type: 'package', package: 'intake', relativePath: 'packages/intake/blueprint.yaml', repository, content: {} },
      { ...openapi('intake', { title: 'Intake API', description: 'Application intake.' }), package: 'intake', repository,
        model: { resources: [{ name: 'Application' }, { name: 'Interview' }] } },
      { ...openapi('intake', { title: 'Intake rules', description: 'Generated from the rules.' }, 'intake-rules-openapi.yaml'), package: 'intake' },
      { ...openapi('intake', { title: 'Screener adapter', description: 'An outside service.' }, 'intake-screener-adapter-openapi.yaml'), package: 'intake', repository, adapter: true },
    ];
    const html = contextPages({ contentDir, docs, config: { name: 'Test' }, mapConfig: { domains: [{ id: 'intake', label: 'Intake' }], events: [], apis: [] } }).get('intake');

    assert.match(html, /Application intake\./);
    assert.doesNotMatch(html, /Generated from the rules|An outside service|<h3/);
    assert.match(html, /Records: <a href="\.\.\/data-dictionaries\/intake\.html#sec-Application">Application<\/a>, Interview\./);
  });

  it('says what the context needs: each list it leaves to fill, what it is for, and who added each entry', () => {
    const registry = (pkg, relativePath, content) => ({ type: 'registry', domain: 'decision-support', package: pkg, relativePath, content: { domain: 'decision-support', type: 'suggestion-subjects', ...content } });
    const docs = [
      { type: 'package', package: 'my-set', relativePath: 'blueprint.yaml', content: {} },
      { ...openapi('decision-support', { title: 'Suggestions' }), package: 'decision-support' },
      registry('decision-support', 'packages/decision-support/subjects.yaml', { description: 'What a suggestion can be about.', entries: {} }),
      registry('intake', 'packages/intake/subjects.yaml', { entries: { interview: { resource: 'Interview', domain: 'intake' } } }),
      registry('my-set', 'subjects.yaml', { entries: { chat: { external: true } } }),
    ];
    const html = pages([{ id: 'decision_support', label: 'Decision Support' }], [], docs).get('decision_support');

    assert.match(html, /<h2>What it needs<\/h2>[\s\S]*suggestion-subjects<\/a>: What a suggestion can be about\.<br>Added: <code>interview<\/code> from intake, <code>chat<\/code> from this set/);
  });

  it("needs nothing when every list it declares has entries of its own", () => {
    const docs = [
      { ...openapi('transcription', { title: 'Transcripts' }), package: 'transcription' },
      { type: 'registry', domain: 'transcription', package: 'transcription', relativePath: 'services.yaml', content: { type: 'transcription-services', entries: { whisper: { description: 'Whisper.' } } } },
    ];
    const html = pages([{ id: 'transcription', label: 'Transcription' }], [], docs).get('transcription');

    assert.doesNotMatch(html, /What it needs/);
  });
});
