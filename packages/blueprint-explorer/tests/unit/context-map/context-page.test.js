import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
});
