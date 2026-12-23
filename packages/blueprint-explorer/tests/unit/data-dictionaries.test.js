/**
 * The data dictionary's page across every context, from the harness's build.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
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
