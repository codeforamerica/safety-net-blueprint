import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contextPages } from '../../../src/context-map/context-page.js';
import { packageDetails } from '../../../src/context-map/context-about.js';

/** The overviews of these domains, which exchange these events, from these documents. */
const pages = (domains, events = [], docs = []) => contextPages({ docs, config: { name: 'Test' }, mapConfig: { domains, events, apis: [] } });

/** A loaded OpenAPI document of a domain. */
const openapi = (domain, info, relativePath = `${domain}-openapi.yaml`) => ({ type: 'openapi', domain, relativePath, content: { info: { 'x-domain': domain, ...info } } });

describe('contextPages', () => {
  it('says what the context is, as its card on the home page does when it has no doc, and leaves a place for a card for each of its pages', () => {
    const html = pages([{ id: 'intake', label: 'Intake', description: 'Application intake and screening.' }]).get('intake');
    assert.doesNotMatch(html, /Package details/, 'its package details are on its Docs page');

    assert.match(html, /<section id="overview"[^>]*><p>Application intake and screening\.<\/p><\/section>\s*<!-- domain cards --><!-- \/domain cards -->/);
  });

  it("shows its doc's Overview whole, every paragraph, before the cards and its Limits after them", () => {
    const dir = mkdtempSync(join(tmpdir(), 'context-page-'));
    try {
      mkdirSync(join(dir, 'docs'), { recursive: true });
      writeFileSync(join(dir, 'docs', 'intake.md'), '# Intake\n\n## Overview\n\nTakes in applications.\n\nUse it to screen them, a paragraph longer than the first, so it would have folded.\n\n## Limits\n\n- **No paper forms.** Scan them first.\n');
      const docs = [{ type: 'package', package: 'intake', path: join(dir, 'blueprint.yaml') }, { ...openapi('intake', { title: 'Intake' }), package: 'intake' }];
      const html = pages([{ id: 'intake', label: 'Intake' }], [], docs).get('intake');
      assert.match(html, /<section id="overview"[^>]*><p>Takes in applications\.<\/p>\s*<p>Use it to screen them[^<]*<\/p>\s*<\/section>\s*<!-- domain cards --><!-- \/domain cards -->\s*<section id="limits"[^>]*><h2>Limits<\/h2>[\s\S]*No paper forms\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('links its Overview as a Docs page does: a contract to its page in the API reference, a missing file as text', () => {
    const dir = mkdtempSync(join(tmpdir(), 'context-page-'));
    try {
      mkdirSync(join(dir, 'docs'), { recursive: true });
      writeFileSync(join(dir, 'docs', 'intake.md'), '# Intake\n\n## Overview\n\nTakes in [applications](../intake-openapi.yaml), as [nothing](missing.md) says.\n');
      const docs = [{ type: 'package', package: 'intake', path: join(dir, 'blueprint.yaml') },
        { ...openapi('intake', { title: 'Intake' }), package: 'intake', path: join(dir, 'intake-openapi.yaml'), content: { info: { 'x-domain': 'intake' }, paths: { '/applications': { get: { tags: ['Applications'] } } } } }];
      const html = pages([{ id: 'intake', label: 'Intake' }], [], docs).get('intake');
      assert.match(html, /Takes in <a href="\.\.\/api-reference\/intake-applications\.html">applications<\/a>, as nothing says\./);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("leaves its package's details to its Docs page: its files as a tree, each linking to its source, and links to them from what it needs", () => {
    const repository = (path) => ({ url: 'https://github.com/example/contracts', path });
    const docs = [
      { type: 'package', package: 'intake', relativePath: 'packages/intake/blueprint.yaml', repository: repository('packages/intake/blueprint.yaml'),
        content: { validators: [{ command: ['node', 'validators/checks.js'], description: 'Checks that each item is unique.' }] } },
      { ...openapi('intake', { title: 'Intake API' }), package: 'intake', repository: repository('packages/intake/contracts/intake-openapi.yaml') },
    ];
    const html = packageDetails({ docs, config: { name: 'Test' }, domain: 'intake' });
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
    const html = packageDetails({ docs, domain: 'decision-support' });

    assert.match(html, /<h2>Lists your project adds to<\/h2>[\s\S]*suggestion-subjects<\/a>: What a suggestion can be about\.<br>Added: <code>interview<\/code> from intake, <code>chat<\/code> from this project/);
  });

  it("needs nothing when every list it declares has entries of its own", () => {
    const docs = [
      { ...openapi('transcription', { title: 'Transcripts' }), package: 'transcription' },
      { type: 'registry', domain: 'transcription', package: 'transcription', relativePath: 'services.yaml', content: { type: 'transcription-services', entries: { whisper: { description: 'Whisper.' } } } },
    ];
    const html = packageDetails({ docs, domain: 'transcription' });

    assert.doesNotMatch(html, /Lists your project adds to/);
  });
});
