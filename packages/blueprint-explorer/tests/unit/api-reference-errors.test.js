/**
 * An error response in the API reference, from the harness's build: it opens
 * to the codes its body can carry, as the contract narrows them.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { build } from '../../src/api-reference.js';

test('opens each error response to the codes it can carry, and only those', async () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'api-reference-'));
  try {
    const quiet = console.error; console.error = () => {};
    try { await build({ contentDir, docs: discover(buildDir).map(load), config: { name: 'Harness' } }); } finally { console.error = quiet; }
    const page = readFileSync(join(contentDir, 'api-reference', 'intake-applications.html'), 'utf8');
    const rows = page.split('<span class="resp-status resp-bad">').slice(1).map((row) => row.split('</details>')[0]);
    const codesOf = (status) => [...rows.find((row) => row.startsWith(`${status}<`)).matchAll(/<dt>(?:<a [^>]*>)?<code>([A-Z_]+)<\/code>/g)].map(([, code]) => code);
    assert.deepEqual(codesOf('404'), ['NOT_FOUND']);
    assert.deepEqual(codesOf('400'), ['BAD_REQUEST', 'INVALID_SORT_FIELD', 'FIELD_NOT_SORTABLE', 'IDEMPOTENCY_KEY_MISSING']);
    assert.match(page, /<dt><a href="\.\/platform-problems-registry\.html#entry-not-found"><code>NOT_FOUND<\/code><\/a><\/dt><dd>The record or address doesn(?:'|&#39;)t exist\.<\/dd>/, 'each with what it means, linked to its entry in the problems registry');
  } finally {
    rmSync(contentDir, { recursive: true, force: true });
  }
});
