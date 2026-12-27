/**
 * A context's pages, as the harness's portal has them: a ruleset page's graph links,
 * no pages across every context for rules, and no state machine or
 * annotation pages, which the API reference's resource pages replace.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { explorerDir } from '@codeforamerica/blueprint-harness/paths.js';


describe('a ruleset’s page', () => {
  const page = readFileSync(join(explorerDir, 'rules-docs/intake-interviewFlags.html'), 'utf8');

  it('shows one output’s graph from its row, and the whole graph again from Show all, hidden until then', () => {
    assert.match(page, /href="#output-flagged\.earnedIncomeVaries">Show graph</);
    assert.match(page, /href="#all-facts" hidden[^>]*>Show all</);
  });
});

describe('pages across every context', () => {
  it('are gone for rules, and there are none for state machines or annotations', () => {
    for (const page of ['state-machine-docs', 'annotations-explorer', 'rules-docs/index.html']) {
      assert.ok(!existsSync(join(explorerDir, page)), page);
    }
  });
});
