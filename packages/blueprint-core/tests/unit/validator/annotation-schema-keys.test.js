/**
 * Annotation keys in `schema:` are checked against every API of the
 * annotation's domain, not only the first: a domain can have several, such as
 * communication's transcripts and transcription sessions.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, validate } from '../../../src/index.js';

const api = (title, schemas) => ({
  openapi: '3.1.0',
  info: { title, version: '1', 'x-domain': 'communication' },
  paths: {},
  components: { schemas },
});

test('a field of the domain\'s second API is a known schema key; a missing one is still reported', () => {
  const dir = mkdtempSync(join(tmpdir(), 'core-annotation-schema-'));
  try {
    const files = {
      'domains/communication/communication-sessions-openapi.yaml': api('Sessions', { Session: { type: 'object', properties: { id: { type: 'string' } } } }),
      'domains/communication/communication-transcripts-openapi.yaml': api('Transcripts', { TranscriptEntry: { type: 'object', properties: { speaker: { type: 'string' } } } }),
      'domains/communication/communication-annotations.yaml': {
        $schema: 'https://blueprint.codeforamerica.org/core/schemas/annotations-schema.yaml', version: '1.0', domain: 'communication',
        schema: { 'transcriptEntry.speaker': { labels: { staff: 'Staff' } }, 'transcriptEntry.nope': { labels: {} } },
      },
    };
    for (const [relativePath, content] of Object.entries(files)) {
      const full = join(dir, relativePath);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, yaml.dump(content));
    }
    const errors = validate(discover(dir).map(load)).results.flatMap((r) => r.errors).filter((e) => e.rule === 'unknown-annotation-schema-key');
    assert.deepEqual(errors.map((e) => e.path.split('#')[1]), ['/schema/transcriptEntry.nope']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
