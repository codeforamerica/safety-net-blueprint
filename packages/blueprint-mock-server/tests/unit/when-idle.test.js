/**
 * mock.whenIdle() settles once the reactions every request so far set off
 * are done, so a test checks what they did at that moment, not after a guessed
 * wait. Against the harness: submitting an application starts a determination
 * in eligibility, by a reaction to intake's event.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createMockServer } from '../../src/server.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const contracts = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
const CASEWORKER = { 'content-type': 'application/json', 'x-caller-id': 'worker-1', 'x-caller-roles': 'case_worker' };
const DRAFT = '22222222-2222-4222-8222-222222222222';

test("whenIdle settles once a request's reactions are done, and at once when there are none", async () => {
  const { log, warn } = console; console.log = () => {}; console.warn = () => {};
  try {
    const mock = await createMockServer({ contracts, seed: true });
    const determinations = async () => (await (await mock.fetch(new Request('http://localhost/eligibility/determinations', { headers: CASEWORKER }))).json()).items.length;
    await mock.whenIdle();
    const before = await determinations();

    const submitted = await mock.fetch(new Request(`http://localhost/intake/applications/${DRAFT}/submit`, { method: 'POST', headers: CASEWORKER, body: '{}' }));
    assert.strictEqual(submitted.status, 200);
    await mock.whenIdle();
    assert.strictEqual(await determinations(), before + 1);
  } finally { console.log = log; console.warn = warn; }
});
