/**
 * A context's pages, as the harness's portal has them: the side menu of its
 * rules, no pages across every context for rules, and no state machine or
 * annotation pages, which the API reference's resource pages replace.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { explorerDir } from '@codeforamerica/blueprint-harness/paths.js';

/** A page's side menu. */
const menuOf = (page) => readFileSync(join(explorerDir, page), 'utf8').match(/<nav id="sidebar">([\s\S]*?)<\/nav>/)[1];

describe('a ruleset’s page', () => {
  const menu = menuOf('rules-docs/intake-interviewFlags.html');

  it('shows every fact, or one output, grouped by the object it is in', () => {
    assert.match(menu, /href="#all-facts">Every fact</);
    assert.match(menu, /<div class="nav-section-label">flagged<\/div>[\s\S]*?href="#output-flagged\.earnedIncomeVaries"[^>]*>earnedIncomeVaries</);
  });
});

describe('pages across every context', () => {
  it('are gone for rules, and there are none for state machines or annotations', () => {
    for (const page of ['state-machine-docs', 'annotations-explorer', 'rules-docs/index.html']) {
      assert.ok(!existsSync(join(explorerDir, page)), page);
    }
  });
});
