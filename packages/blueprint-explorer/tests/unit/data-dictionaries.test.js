/**
 * The data dictionary's page across every context, from the harness's build.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { tmpdir } from 'node:os';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { build } from '../../src/data-dictionaries/build.js';

test("lists every context's records, each opening its fields on its context's page", async () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'data-dictionaries-'));
  try {
    const quiet = console.error; console.error = () => {};
    try { await build({ contentDir, docs: discover(buildDir).map(load), config: { name: 'Harness' } }); } finally { console.error = quiet; }
    const page = readFileSync(join(contentDir, 'data-dictionaries', 'index.html'), 'utf8');
    assert.match(page, /<td><a href="intake\.html">Intake<\/a><\/td>\s*<td><a href="intake\.html#sec-Application"><strong>Application<\/strong><\/a><\/td>/);
    assert.match(page, /<a class="nav-link nav-group" href="transcription\.html">Transcription<\/a>/, "its menu, by context, each opening the context's page");
    assert.match(page, /Every record, by domain, for \d+ domains/);
  } finally {
    rmSync(contentDir, { recursive: true, force: true });
  }
});

test("Export CSV writes each shown field's type, policies and data classification", async () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'data-dictionaries-'));
  try {
    const docs = discover(buildDir).map(load);
    const annotations = docs.find((doc) => doc.type === 'annotations' && doc.content?.domain === 'intake' && doc.content.schema?.['application.submittedAt']);
    assert.ok(annotations, "the harness's intake annotations cite policies for application.submittedAt");
    annotations.content.schema['application.submittedAt'].dataClassification = ['pii', 'sensitive'];
    const quiet = console.error; console.error = () => {};
    try { await build({ contentDir, docs, config: { name: 'Harness' } }); } finally { console.error = quiet; }
    const page = readFileSync(join(contentDir, 'data-dictionaries', 'intake.html'), 'utf8');

    // The page's cards, as the browser would give them to its script: their
    // data attributes, with one hidden by a search, as layout.js hides it.
    const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const cards = [...page.matchAll(/<div class="card content-item"([^>]*)>/g)].map(([, attrs]) => ({
      dataset: Object.fromEntries([...attrs.matchAll(/data-([a-z]+)="([^"]*)"/g)].map(([, key, value]) => [key, unescape(value)])),
      style: { display: '' },
      closest: () => ({ style: { display: '' } }),
    }));
    const hidden = cards.find((card) => card.dataset.path !== 'application.submittedAt');
    hidden.style.display = 'none';
    let href = '';
    const document = {
      querySelectorAll: (selector) => (selector === '.card' ? cards : []),
      createElement: () => ({ click() { href = this.href; } }),
    };
    const exportCsv = /function exportCsv\(\) \{[\s\S]*?\n\}\n/.exec(page)[0];
    runInNewContext(`${exportCsv}\nexportCsv();`, { document });

    const rows = decodeURIComponent(href.replace(/^data:text\/csv;charset=utf-8,/, '')).split('\n').map((line) => JSON.parse(`[${line}]`));
    assert.deepEqual(rows[0], ['path', 'type', 'policies', 'dataClassification']);
    const row = rows.find(([path]) => path === 'application.submittedAt');
    assert.equal(row[1], 'datetime');
    assert.match(row[2], /^snap-processing-clock;medicaid-processing-clock/, 'the policies, from the chips the card shows');
    assert.equal(row[3], 'pii;sensitive');
    assert.equal(rows.length, cards.length, 'every field shown, and not the one the search hid');
    assert.ok(!rows.some(([path]) => path === hidden.dataset.path));
  } finally {
    rmSync(contentDir, { recursive: true, force: true });
  }
});
