/**
 * The data dictionary's page across every context, from the harness's build.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { tmpdir } from 'node:os';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { build } from '../../src/data-dictionaries/build.js';

test("writes a page for each context's records, and none across them, which the contexts' own pages cover", async () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'data-dictionaries-'));
  try {
    const quiet = console.error; console.error = () => {};
    try { await build({ contentDir, docs: discover(buildDir).map(load), config: { name: 'Harness' } }); } finally { console.error = quiet; }
    assert.match(readFileSync(join(contentDir, 'data-dictionaries', 'intake.html'), 'utf8'), /id="sec-Application"/);
    const transcription = readFileSync(join(contentDir, 'data-dictionaries', 'transcription.html'), 'utf8');
    assert.match(transcription, /id="field-session\.consentGiven"[^>]*>(?:(?!<div class="card content-item")[\s\S])*<div class="field-desc">Must be <code[^>]*>true<\/code>, confirming/, "each field says what it is, from its schema's description");
    assert.ok(!existsSync(join(contentDir, 'data-dictionaries', 'index.html')));
  } finally {
    rmSync(contentDir, { recursive: true, force: true });
  }
});

test("Export CSV writes each shown field's type, description, policies and data classification", async () => {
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
    assert.deepEqual(rows[0], ['path', 'type', 'description', 'policies', 'dataClassification']);
    const row = rows.find(([path]) => path === 'application.submittedAt');
    assert.equal(row[1], 'datetime');
    assert.ok(row[2], 'its description');
    assert.match(row[3], /^snap-processing-clock;medicaid-processing-clock/, 'the policies, from the chips the card shows');
    assert.equal(row[4], 'pii;sensitive');
    assert.equal(rows.length, cards.length, 'every field shown, and not the one the search hid');
    assert.ok(!rows.some(([path]) => path === hidden.dataset.path));
  } finally {
    rmSync(contentDir, { recursive: true, force: true });
  }
});

test("a field with one fixed value has that value's type, not string", async () => {
  const { buildLeaf } = await import('../../src/data-dictionaries/generate-field-inventory.mjs');
  assert.equal(buildLeaf({ const: true }).type, 'boolean');
  assert.equal(buildLeaf({ const: 3 }).type, 'number');
  assert.equal(buildLeaf({ const: 'open' }).type, 'string');
  assert.equal(buildLeaf({ type: 'integer', const: 3 }).type, 'integer', 'a declared type wins');
});
