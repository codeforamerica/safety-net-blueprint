/**
 * Annotation keys that name a value: an enum field's value in `schema:`, a
 * state machine's state in `state-machine:`, and a registry's entry in
 * `registry:`. Each is checked against the contract that defines it.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import yaml from 'js-yaml';

import { discover, load, validate } from '../../../src/index.js';

const CORE = 'https://contracts.codeforamerica.org/core/schemas';

/** The annotation key errors for a set made of these files, as `section/key`. */
function keyErrors(files) {
  const dir = mkdtempSync(join(tmpdir(), 'core-annotation-values-'));
  try {
    for (const [relativePath, content] of Object.entries(files)) {
      const full = join(dir, relativePath);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, yaml.dump(content));
    }
    return validate(discover(dir).map(load)).results.flatMap((r) => r.errors)
      .filter((e) => e.rule.startsWith('unknown-annotation-'))
      .map((e) => e.path.split('#')[1]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const files = (annotations) => ({
  'domains/communication/communication-transcripts-openapi.yaml': {
    openapi: '3.1.0',
    info: { title: 'Transcripts', version: '1', 'x-domain': 'communication' },
    paths: {},
    components: {
      schemas: {
        Speaker: { type: 'string', enum: ['staff', 'client'] },
        TranscriptEntry: {
          type: 'object',
          properties: {
            speaker: { $ref: '#/components/schemas/Speaker' },
            channel: { type: 'string', enum: ['phone', 'in_person'] },
          },
        },
      },
    },
  },
  'domains/communication/communication-transcripts-state-machine.yaml': {
    $schema: `${CORE}/state-machine-schema.yaml`,
    domain: 'communication',
    machines: [{ object: 'Transcript', states: [{ id: 'recording' }, { id: 'closed' }], initialState: 'recording' }],
  },
  'domains/communication/communication-registry-transcription-services.yaml': {
    $schema: `${CORE}/registry-schema.yaml`,
    domain: 'communication',
    type: 'transcription-services',
    entries: { 'aws-transcribe': { description: 'Amazon Transcribe.' } },
  },
  'domains/communication/communication-annotations.yaml': {
    $schema: `${CORE}/annotations-schema.yaml`,
    domain: 'communication',
    ...annotations,
  },
});

test('an enum field\'s values are schema keys, named or written on the field; a value it lacks is reported', () => {
  assert.deepEqual(keyErrors(files({
    schema: {
      'transcriptEntry.speaker.staff': { label: 'Staff' },
      'transcriptEntry.channel.in_person': { label: 'In person' },
      'transcriptEntry.speaker.robot': { label: 'Robot' },
    },
  })), ['/schema/transcriptEntry.speaker.robot']);
});

test('a state machine\'s states are state-machine keys; a state it lacks is reported', () => {
  assert.deepEqual(keyErrors(files({
    'state-machine': {
      'transcript.recording': { label: 'Recording' },
      'transcript.archived': { label: 'Archived' },
    },
  })), ['/state-machine/transcript.archived']);
});

test('a registry\'s entries are registry keys; an entry it lacks, or a registry the domain has none of, is reported', () => {
  assert.deepEqual(keyErrors(files({
    registry: {
      'transcription-services.aws-transcribe': { label: 'Amazon Transcribe' },
      'transcription-services.nope': { label: 'Nope' },
      'translation-services.deepl': { label: 'DeepL' },
    },
  })), ['/registry/transcription-services.nope', '/registry/translation-services.deepl']);
});
