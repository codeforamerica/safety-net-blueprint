/**
 * An environment's routing is released with it: release checks it against
 * the released contracts, and refuses routing that doesn't fit them.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discover, load, release } from '../../src/index.js';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';

const built = discover(buildDir).map(load);
// Every address the build needs, as an environment's env file gives them.
const names = ['DECISION_SUPPORT', 'DOCUMENT_MANAGEMENT', 'ELIGIBILITY', 'INTAKE', 'PLATFORM', 'TRANSCRIPTION', 'TRANSCRIPTION_SESSIONS_ADAPTER'];
const envFile = names.map((name) => `${name}_URL=/${name.toLowerCase()}`).join('\n');
const env = {};

test('routing that fits the contracts releases', () => {
  const routing = { routing: [{ domain: 'transcription', to: 'https://transcription.example.org' }] };
  assert.doesNotThrow(() => release(built, { envFile, env, routing }));
});

test('routing that names what the contracts don\'t declare is refused, naming each problem', () => {
  const routing = { routing: [{ domain: 'transcription', api: 'transcriptz', to: 'https://x.example' }, { operation: 'nada', to: 'https://x.example' }] };
  assert.throws(() => release(built, { envFile, env, routing }),
    (error) => /The routing is not valid/.test(error.message) && /transcriptz/.test(error.message) && /nada/.test(error.message));
});
