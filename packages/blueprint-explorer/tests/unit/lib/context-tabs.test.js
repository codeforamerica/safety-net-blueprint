import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTEXT_TABS } from '../../../src/lib/html.js';
import { addContextTabs } from '../../../src/lib/context-tabs.js';

/** A site with these pages, each with the context tabs' place in its header. */
function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'context-tabs-'));
  for (const page of pages) {
    mkdirSync(join(dir, page, '..'), { recursive: true });
    writeFileSync(join(dir, page), `<body>${CONTEXT_TABS}<main></main></body>`);
  }
  return dir;
}

const read = (dir, page) => readFileSync(join(dir, page), 'utf8');

describe('addContextTabs', () => {
  it("gives each of a context's pages a tab, on each of them", () => {
    const dir = site(['context-map/domain_decision_support.html', 'api-reference/decision-support.html', 'event-catalog/decision-support.html']);
    addContextTabs(dir, [{ id: 'decision_support', label: 'Decision Support' }]);

    for (const page of ['context-map/domain_decision_support.html', 'api-reference/decision-support.html']) {
      const html = read(dir, page);
      assert.match(html, />Decision Support</);
      assert.match(html, /href="\.\.\/context-map\/domain_decision_support\.html"[^>]*>Overview</);
      assert.match(html, /href="\.\.\/api-reference\/decision-support\.html"[^>]*>APIs</);
      assert.match(html, /href="\.\.\/event-catalog\/decision-support\.html"[^>]*>Events</);
      assert.doesNotMatch(html, /State machines|Data dictionary/);
    }
  });

  it('marks the tab of the page it is on', () => {
    const dir = site(['context-map/domain_intake.html', 'api-reference/intake.html']);
    addContextTabs(dir, [{ id: 'intake', label: 'Intake' }]);

    assert.match(read(dir, 'api-reference/intake.html'), /aria-current="page"[^>]*>APIs</);
    assert.match(read(dir, 'context-map/domain_intake.html'), /aria-current="page"[^>]*>Overview</);
  });

  it('names each ruleset when a context has more than one', () => {
    const one = site(['rules-docs/intake-interviewFlags.html']);
    addContextTabs(one, [{ id: 'intake', label: 'Intake' }]);
    assert.match(read(one, 'rules-docs/intake-interviewFlags.html'), />Rules</);

    const two = site(['rules-docs/intake-interviewFlags.html', 'rules-docs/intake-expeditedSnap.html']);
    addContextTabs(two, [{ id: 'intake', label: 'Intake' }]);
    assert.match(read(two, 'rules-docs/intake-interviewFlags.html'), />Rules: Expedited snap<[\s\S]*>Rules: Interview flags</);
  });

  it('ends with its Scenarios and Playground, after the rest, as the bar across the top does', () => {
    const dir = site(['context-map/domain_transcription.html', 'annotations-explorer/registries-transcription.html', 'scenarios/transcription.html', 'playground/transcription.html']);
    addContextTabs(dir, [{ id: 'transcription', label: 'Transcription' }]);

    assert.match(read(dir, 'context-map/domain_transcription.html'), />Registries<[\s\S]*href="\.\.\/scenarios\/transcription\.html"[^>]*>Scenarios<[\s\S]*href="\.\.\/playground\/transcription\.html"[^>]*>Playground</);
    assert.match(read(dir, 'scenarios/transcription.html'), /aria-current="page"[^>]*>Scenarios</);
  });

  it("gives each of a domain's registries its Registries tab", () => {
    const dir = site(['annotations-explorer/registries-platform.html', 'annotations-explorer/platform-patterns.html']);
    addContextTabs(dir, [{ id: 'platform', label: 'Platform' }]);

    assert.match(read(dir, 'annotations-explorer/platform-patterns.html'), /aria-current="page"[^>]*>Registries</);
  });

  it("leaves a page about no context without tabs", () => {
    const dir = site(['api-reference/index.html']);
    addContextTabs(dir, [{ id: 'intake', label: 'Intake' }]);

    assert.equal(read(dir, 'api-reference/index.html'), `<body>${CONTEXT_TABS}<main></main></body>`);
  });
});
