/**
 * The sections a site hides (the settings' `hide`): not built, no card on the
 * home page, and links into them shown as plain text, or removed when they only
 * point somewhere, on the pages the build writes and in what a page draws itself.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { linksIntoHidden, unlinkHidden } from '../../../src/lib/hidden-sections.js';
import { pagesUnder } from '../../../src/lib/paths.js';
import yaml from 'js-yaml';
import { discover, load } from '@codeforamerica/blueprint-core';
import { siteFrom } from '../../../src/site.js';
import { buildPortal } from '../../../src/portal.js';
import { buildDir, blueprintFile, harnessDir, releasesDir, fetchClientsDir } from '@codeforamerica/blueprint-harness/paths.js';

/** Run without the build's progress. */
const quiet = async (fn) => {
  const log = console.error; console.error = () => {};
  try { return await fn(); } finally { console.error = log; }
};

/** The harness's settings for the explorer, from its blueprint.yaml. */
const harnessSettings = () => yaml.load(readFileSync(blueprintFile, 'utf8')).packages['@codeforamerica/blueprint-explorer'];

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

describe('a site with sections hidden', () => {
  it('the documentation builds none of them and leaves no link into them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    const outDir = join(dir, 'site');
    // The harness's settings, its files beside its blueprint.yaml.
    const site = { docs: discover(buildDir).map(load), config: { ...harnessSettings(), hide: ['state-machine-docs', 'scenarios'] }, configDir: harnessDir, outDir };
    await quiet(() => siteFrom(site));
    try {
      assert.ok(!existsSync(join(outDir, 'state-machine-docs')), 'it is not built');
      assert.ok(!existsSync(join(outDir, 'mock')), 'and the documentation runs nothing');
      assert.doesNotMatch(readFileSync(join(outDir, 'index.html'), 'utf8'), /State Machine Docs/, 'the home page has no card for it');
      for (const file of pagesUnder(outDir)) {
        // A link to another site, such as a file's place in its repository, isn't into the site.
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="(?![a-z]+:)[^"]*(state-machine-docs|scenarios)\//, `${file} links into neither`);
      }
      assert.doesNotMatch(readFileSync(join(outDir, 'api-reference', 'intake.html'), 'utf8'), /State machine →/, 'a badge into a hidden section is gone, text and all');
      assert.doesNotMatch(readFileSync(join(outDir, 'api-reference', 'transcription.html'), 'utf8'), /See it work/);
      await assert.rejects(siteFrom({ ...site, only: 'state-machine-docs' }), /state-machine-docs is hidden in the explorer's settings/);
      await assert.rejects(siteFrom({ ...site, only: 'scenarios' }), /scenarios is hidden in the explorer's settings/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a portal adds none it hides, and what it adds knows which are hidden', async () => {
    // The harness's build, with its settings hiding Scenarios, as a set's blueprint.yaml would.
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    const build = join(dir, 'build');
    cpSync(buildDir, build, { recursive: true });
    const blueprint = join(build, 'blueprint.yaml');
    const content = yaml.load(readFileSync(blueprint, 'utf8'));
    content.packages['@codeforamerica/blueprint-explorer'].hide = ['scenarios'];
    writeFileSync(blueprint, yaml.dump(content));
    const out = join(dir, 'portal');
    await quiet(() => buildPortal({ build, releases: [join(releasesDir, 'dev-browser')], out, clients: fetchClientsDir }));
    try {
      assert.ok(!existsSync(join(out, 'scenarios')), 'it is not built');
      assert.ok(existsSync(join(out, 'mock', 'mock.js')), 'the mock is, for Try it and the playground');
      assert.doesNotMatch(readFileSync(join(out, 'index.html'), 'utf8'), /<h4>[^<]*Scenarios/, 'the home page has no card for it');
      for (const file of pagesUnder(out)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="[^"]*scenarios\//, `${file} links into it`);
      }
      assert.match(readFileSync(join(out, 'api-reference', 'transcription.html'), 'utf8'),
        /id="blueprint-hidden-sections">\["scenarios"\]/, 'a page that runs the mock knows which are hidden');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
