import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contextPages } from '../../../src/context-map/context-page.js';

/** The overviews of these domains, which exchange these events, from these documents. */
const pages = (domains, events = [], docs = []) => contextPages({ docs, config: { name: 'Test' }, mapConfig: { domains, events, apis: [] } });

/** A loaded OpenAPI document of a domain. */
const openapi = (domain, info, relativePath = `${domain}-openapi.yaml`) => ({ type: 'openapi', domain, relativePath, content: { info: { 'x-domain': domain, ...info } } });

describe('contextPages', () => {
  it('says what the context is, as its card on the home page does when it has no doc, and leaves places for its doc\'s link and a card for each of its pages', () => {
    const html = pages([{ id: 'intake', label: 'Intake', description: 'Application intake and screening.' }]).get('intake');

    assert.match(html, /<section id="overview"[^>]*><p>Application intake and screening\.<!-- read more --><!-- \/read more --><\/p><\/section>\s*<!-- domain cards --><!-- \/domain cards -->/);
  });

  it("shows its package's files as a tree, each linking to its source, and links what the overview names to them", () => {
    const repository = (path) => ({ url: 'https://github.com/example/contracts', path });
    const docs = [
      { type: 'package', package: 'intake', relativePath: 'packages/intake/blueprint.yaml', repository: repository('packages/intake/blueprint.yaml'),
        content: { validators: [{ command: ['node', 'validators/checks.js'], description: 'Checks that each item is unique.' }] } },
      { ...openapi('intake', { title: 'Intake API' }), package: 'intake', repository: repository('packages/intake/contracts/intake-openapi.yaml') },
    ];
    const html = pages([{ id: 'intake', label: 'Intake' }], [], docs).get('intake');
    const files = html.slice(html.indexOf('<h2>Files</h2>'));

    assert.match(files, /<tr id="file-intake-contracts-intake-openapi-yaml"><td class="ctx-file" style="padding-left:1\.1rem"><a href="https:\/\/github\.com\/example\/contracts\/blob\/[^"]*packages\/intake\/contracts\/intake-openapi\.yaml">intake-<wbr>openapi\.yaml<\/a><\/td><td class="ctx-about">An API[^<]*<\/td>/);
    assert.match(files, /<tr id="file-intake-validators-checks-js">[\s\S]*?checks\.js[\s\S]*?<td class="ctx-about">Validator: Checks that each item is unique\.<\/td>/);
    assert.match(html, /<a href="#file-intake-validators-checks-js">validators\/checks\.js<\/a>: Checks that each item is unique\./);
  });

  it('draws the contexts it exchanges calls and events with, each linking to its own', () => {
    const domains = [{ id: 'intake', label: 'Intake' }, { id: 'eligibility', label: 'Eligibility' }];
    const html = pages(domains, [{ name: 'intake.application.submitted', publisher: 'intake', subscribers: ['eligibility'] }]).get('intake');

    assert.match(html, /intake\.application\.submitted/);
    assert.match(html, /<a href="domain_eligibility\.html">/);
  });

  it('says when a context exchanges no calls, events or references with another, and shares no kernel', () => {
    const html = pages([{ id: 'communication', label: 'Communication' }, { id: 'intake', label: 'Intake' }]).get('communication');

    assert.match(html, /Communication doesn't depend on another domain, no other domain depends on it, and it shares no definitions with one\./);
  });

  it('has no relationships when it is the only context', () => {
    const html = pages([{ id: 'communication', label: 'Communication' }]).get('communication');

    assert.doesNotMatch(html, /Context map/);
  });

  it('says what the context needs: each registry it leaves empty, what it is for, and who added each entry', () => {
    const registry = (pkg, relativePath, content) => ({ type: 'registry', domain: 'decision-support', package: pkg, relativePath, content: { domain: 'decision-support', type: 'suggestion-subjects', ...content } });
    const docs = [
      { type: 'package', package: 'my-set', relativePath: 'blueprint.yaml', content: {} },
      { ...openapi('decision-support', { title: 'Suggestions' }), package: 'decision-support' },
      registry('decision-support', 'packages/decision-support/subjects.yaml', { description: 'What a suggestion can be about.', entries: {} }),
      registry('intake', 'packages/intake/subjects.yaml', { entries: { interview: { resource: 'Interview', domain: 'intake' } } }),
      registry('my-set', 'subjects.yaml', { entries: { chat: { external: true } } }),
    ];
    const html = pages([{ id: 'decision_support', label: 'Decision Support' }], [], docs).get('decision_support');

    assert.match(html, /<h2>What it needs<\/h2>[\s\S]*suggestion-subjects<\/a>: What a suggestion can be about\.<br>Added: <code>interview<\/code> from intake, <code>chat<\/code> from this project/);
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
