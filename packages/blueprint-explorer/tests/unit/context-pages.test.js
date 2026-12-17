/**
 * A context's pages, as the harness's portal has them: the side menus of its
 * state machines and rules, and no pages across every context for those, or
 * for data dictionaries, which each context's tabs replace.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { explorerDir } from '@codeforamerica/blueprint-harness/paths.js';

/** A page's side menu. */
const menuOf = (page) => readFileSync(join(explorerDir, page), 'utf8').match(/<nav id="sidebar">([\s\S]*?)<\/nav>/)[1];

describe('a context’s state machines page', () => {
  const menu = menuOf('state-machine-docs/communication.html');

  it('lists each machine, and each of its parts the page has', () => {
    assert.match(menu, /href="#machine-transcriptionsession"[^>]*>TranscriptionSession</);
    assert.match(menu, /href="#machine-transcript"[^>]*>Transcript</);
    assert.match(menu, /href="#machine-transcript-states"[^>]*>States</);
    assert.match(menu, /href="#machine-transcript-actions"[^>]*>Actions</);
  });

  it('links only parts the page has', () => {
    const page = readFileSync(join(explorerDir, 'state-machine-docs/communication.html'), 'utf8');
    for (const [, part] of menu.matchAll(/href="#(machine-[^"]+)"/g)) {
      assert.ok(page.includes(`id="${part}"`), part);
    }
  });
});

describe('a ruleset’s page', () => {
  const menu = menuOf('rules-docs/intake-interviewFlags.html');

  it('shows every fact, or one output, grouped by the object it is in', () => {
    assert.match(menu, /href="#all-facts">Every fact</);
    assert.match(menu, /<div class="nav-section-label">flagged<\/div>[\s\S]*?href="#output-flagged\.earnedIncomeVaries"[^>]*>earnedIncomeVaries</);
  });
});

describe('pages across every context', () => {
  it('are gone for state machines, rules and data dictionaries', () => {
    for (const page of ['state-machine-docs/index.html', 'state-machine-docs/events.html', 'state-machine-docs/index.md', 'state-machine-docs/events.md', 'rules-docs/index.html', 'data-dictionaries/index.html']) {
      assert.ok(!existsSync(join(explorerDir, page)), page);
    }
  });
});
