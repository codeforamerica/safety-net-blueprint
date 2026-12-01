/**
 * The sections a site hides (config.yaml's `hide`): not built, no card on the
 * home page, and links into them shown as plain text, or removed when they only
 * point somewhere, on the pages the build writes and in what a page draws itself.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { linksIntoHidden, unlinkHidden } from '../../../src/lib/hidden-sections.js';
import { pagesUnder } from '../../../src/lib/paths.js';
import { buildSite } from '../../../src/site.js';
import { buildDir, environmentsDir, explorerConfigDir } from '@codeforamerica/blueprint-harness/paths.js';

const root = 'file:///site/';
const page = 'file:///site/api-reference/intake.html';

describe('a link into a hidden section', () => {
  it('is one whose target is under that section, however it is written', () => {
    const hidden = ['state-machine-docs'];
    assert.equal(linksIntoHidden('../state-machine-docs/intake.html#action-application-submit', page, root, hidden), true);
    assert.equal(linksIntoHidden('file:///site/state-machine-docs/index.html', page, root, hidden), true);
    assert.equal(linksIntoHidden('../event-catalog/intake.html', page, root, hidden), false);
    assert.equal(linksIntoHidden('#op-get-applications', page, root, hidden), false);
    assert.equal(linksIntoHidden('https://example.com/state-machine-docs/x.html', page, root, hidden), false);
  });

  it('is replaced by its text on a page, and other links are left alone', () => {
    const html = '<p><a href="../state-machine-docs/intake.html" style="color:red">State machine →</a> and <a href="../event-catalog/intake.html">Events</a></p>';
    assert.equal(unlinkHidden(html, page, root, ['state-machine-docs']),
      '<p>State machine → and <a href="../event-catalog/intake.html">Events</a></p>');
    assert.equal(unlinkHidden(html, page, root, []), html);
  });

  it('is removed whole when it only points somewhere, alone or in a phrase of links', () => {
    const badge = '<td>Submit <a data-pointer href="../state-machine-docs/intake.html">State machine →</a></td>';
    assert.equal(unlinkHidden(badge, page, root, ['state-machine-docs']), '<td>Submit </td>');
    const phrase = '<p><span data-pointer>See it work: <a href="../scenarios/index.html#tour=a">A</a>, <a href="../scenarios/index.html#tour=b">B</a>.</span> <a data-pointer href="../playground/conversation.html">Try it live</a></p>';
    assert.equal(unlinkHidden(phrase, page, root, ['scenarios']),
      '<p> <a data-pointer href="../playground/conversation.html">Try it live</a></p>', 'a pointer into a section that is shown stays');
  });
});

describe('buildSite with sections hidden', () => {
  it('builds none of them, keeps the mock, and leaves no link into them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    // The harness's explorer config, beside the environments it names.
    const configDir = join(dir, 'explorer');
    const outDir = join(dir, 'site');
    cpSync(explorerConfigDir, configDir, { recursive: true });
    cpSync(environmentsDir, join(dir, 'environments'), { recursive: true });
    appendFileSync(join(configDir, 'config.yaml'), '\nhide: [state-machine-docs, scenarios]\n');
    const log = console.log; console.log = () => {};
    try {
      await buildSite({ builtDir: buildDir, outDir, configDir });
    } finally {
      console.log = log;
    }
    try {
      assert.ok(!existsSync(join(outDir, 'state-machine-docs')) && !existsSync(join(outDir, 'scenarios')), 'neither is built');
      assert.ok(existsSync(join(outDir, 'mock', 'mock.js')), 'the mock is, for Try it and the playground');
      const home = readFileSync(join(outDir, 'index.html'), 'utf8');
      assert.doesNotMatch(home, /State Machine Docs|<h4>[^<]*Scenarios/, 'the home page has no card for either');
      for (const file of pagesUnder(outDir)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="[^"]*(state-machine-docs|scenarios)\//, `${file} links into neither`);
      }
      const intake = readFileSync(join(outDir, 'api-reference', 'intake.html'), 'utf8');
      assert.doesNotMatch(intake, /State machine →/, 'a badge into a hidden section is gone, text and all');
      assert.doesNotMatch(readFileSync(join(outDir, 'api-reference', 'communication-transcripts.html'), 'utf8'), /See it work/);
      assert.match(readFileSync(join(outDir, 'api-reference', 'communication-transcripts.html'), 'utf8'),
        /id="blueprint-hidden-sections">\["state-machine-docs","scenarios"\]/, 'a page that runs the mock knows which are hidden');
      await assert.rejects(buildSite({ builtDir: buildDir, outDir, configDir, only: 'scenarios' }), /scenarios is hidden in config\.yaml/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
