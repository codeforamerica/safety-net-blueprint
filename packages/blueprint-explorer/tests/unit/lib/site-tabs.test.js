import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SITE_TABS } from '../../../src/lib/html.js';
import { addSiteTabs } from '../../../src/lib/site-tabs.js';

/** A site with these pages, each with the tabs' place in its header. */
function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'site-tabs-'));
  for (const page of pages) {
    mkdirSync(join(dir, page, '..'), { recursive: true });
    writeFileSync(join(dir, page), `<body>${SITE_TABS}<main></main></body>`);
  }
  return dir;
}

describe('addSiteTabs', () => {
  it('has a tab for each section the site has, linked from where the page is', () => {
    const dir = site(['index.html', 'api-reference/index.html', 'api-reference/intake.html']);
    addSiteTabs(dir, { name: 'Test' });

    const home = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.match(home, /href="index\.html"[^>]*>Domains</);
    assert.match(home, /href="api-reference\/index\.html"[^>]*>APIs</);
    assert.doesNotMatch(home, /Events|Scenarios|Playground/);
    assert.match(readFileSync(join(dir, 'api-reference/intake.html'), 'utf8'), /href="\.\.\/index\.html"[^>]*>Domains</);
  });

  it("marks the tab of the page's section", () => {
    const dir = site(['index.html', 'api-reference/index.html', 'api-reference/intake.html']);
    addSiteTabs(dir, { name: 'Test' });

    const page = readFileSync(join(dir, 'api-reference/intake.html'), 'utf8');
    assert.match(page, /aria-current="page"[^>]*>APIs</);
    assert.doesNotMatch(page, /aria-current="page"[^>]*>Domains</);
  });

  it('adds the tabs of sections added later, as a portal does', () => {
    const dir = site(['index.html']);
    addSiteTabs(dir, { name: 'Test' });
    mkdirSync(join(dir, 'scenarios'));
    writeFileSync(join(dir, 'scenarios/index.html'), `<body>${SITE_TABS}</body>`);
    addSiteTabs(dir, { name: 'Test' });

    const home = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.match(home, />Scenarios</);
    assert.equal(home.match(/class="site-tabs"/g).length, 1);
  });

  it('puts a page about a domain under Domains when no tab has its name', () => {
    const dir = site(['index.html', 'api-reference/index.html']);
    mkdirSync(join(dir, 'annotations-explorer'));
    writeFileSync(join(dir, 'annotations-explorer/intake.html'), `<body>${SITE_TABS}<nav class="context-tabs"><a href="#" aria-current="page">Annotations</a></nav></body>`);
    addSiteTabs(dir, { name: 'Test' });

    assert.match(readFileSync(join(dir, 'annotations-explorer/intake.html'), 'utf8'), /aria-current="page"[^>]*>Domains</);
  });

  it("puts a page about a domain under the tab with its name", () => {
    const dir = site(['index.html', 'api-reference/index.html']);
    writeFileSync(join(dir, 'api-reference/intake.html'), `<body>${SITE_TABS}<nav class="context-tabs"><a href="#" aria-current="page">APIs</a></nav></body>`);
    addSiteTabs(dir, { name: 'Test' });

    assert.match(readFileSync(join(dir, 'api-reference/intake.html'), 'utf8'), /aria-current="page"[^>]*>APIs</);
  });

  it("keeps a site's own page in its section, though it has a context's tabs, none of them current", () => {
    const dir = site(['index.html', 'annotations-explorer/index.html']);
    writeFileSync(join(dir, 'annotations-explorer/index.html'), `<body>${SITE_TABS}<nav class="context-tabs"><a href="#">Overview</a></nav></body>`);
    addSiteTabs(dir, { name: 'Test' });

    assert.match(readFileSync(join(dir, 'annotations-explorer/index.html'), 'utf8'), /aria-current="page"[^>]*>Registries</);
  });
});
