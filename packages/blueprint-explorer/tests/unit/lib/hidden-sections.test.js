/**
 * What a site hides of its domains, by its place in the menu (menu,
 * autogenerate: domains, hide): a page in every domain (every domain's rules, the rules
 * section), a domain, a resource, or a page of one domain's: not in the site,
 * not in the menu, no card on the home page, and links into them shown as
 * plain text, or removed when they only point somewhere, on the pages the
 * build writes and in what a page draws itself.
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
import { buildDir, blueprintFile, harnessDir, releasesDir } from '@codeforamerica/blueprint-harness/paths.js';

/** Run without the build's progress. */
const quiet = async (fn) => {
  const log = console.error; console.error = () => {};
  try { return await fn(); } finally { console.error = log; }
};

/** The harness's settings for the explorer, from its blueprint.yaml. */
const harnessSettings = () => yaml.load(readFileSync(blueprintFile, 'utf8')).packages['@codeforamerica/blueprint-explorer'];

/** The harness's settings, with its menu hiding these of the domains. */
const hiding = (...paths) => ({ ...harnessSettings(), menu: [{ autogenerate: 'domains', hide: paths }, { autogenerate: 'docs' }] });

const root = 'file:///site/';
const page = 'file:///site/api-reference/intake.html';

describe('a link into a hidden section', () => {
  it('is one whose target is under that section, or is a hidden page, however it is written', () => {
    const hidden = ['state-machine-docs'];
    assert.equal(linksIntoHidden('../state-machine-docs/intake.html#action-application-submit', page, root, hidden), true);
    assert.equal(linksIntoHidden('file:///site/state-machine-docs/index.html', page, root, hidden), true);
    assert.equal(linksIntoHidden('../event-catalog/intake.html', page, root, hidden), false);
    assert.equal(linksIntoHidden('#op-get-applications', page, root, hidden), false);
    assert.equal(linksIntoHidden('https://example.com/state-machine-docs/x.html', page, root, hidden), false);
    // A hidden domain's page, by its path in the site.
    assert.equal(linksIntoHidden('../api-reference/platform-events.html#op-get-events', page, root, ['api-reference/platform-events.html']), true);
    assert.equal(linksIntoHidden('../api-reference/platform.html', page, root, ['api-reference/platform-events.html']), false);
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
    const config = hiding('*/rules', '*/guides');
    const site = { docs: discover(buildDir).map(load), config, configDir: harnessDir, outDir };
    await quiet(() => siteFrom(site));
    try {
      assert.ok(!existsSync(join(outDir, 'rules-docs')), 'it is not built');
      assert.ok(!existsSync(join(outDir, 'mock')), 'and the documentation runs nothing');
      for (const file of pagesUnder(outDir)) {
        // A link to another site, such as a file's place in its repository, isn't into the site.
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="(?![a-z]+:)[^"]*(rules-docs|scenarios)\//, `${file} links into neither`);
      }
      assert.doesNotMatch(readFileSync(join(outDir, 'context-map', 'domain_transcription.html'), 'utf8'), /See it work/, 'a pointer into a hidden section is gone, text and all');
      await assert.rejects(siteFrom({ ...site, only: 'rules' }), /rules is hidden in the Explorer's menu/);
      await assert.rejects(siteFrom({ ...site, only: 'scenarios' }), /scenarios is hidden in the Explorer's menu/);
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
    content.packages['@codeforamerica/blueprint-explorer'] = hiding('*/guides');
    writeFileSync(blueprint, yaml.dump(content));
    const out = join(dir, 'portal');
    await quiet(() => buildPortal({ build, releases: [join(releasesDir, 'dev-browser')], out }));
    try {
      assert.ok(!existsSync(join(out, 'scenarios')), 'it is not built');
      assert.ok(existsSync(join(out, 'mock', 'mock.js')), 'the mock is, for Try it and the playground');
      assert.doesNotMatch(readFileSync(join(out, 'index.html'), 'utf8'), /<h4>[^<]*Scenarios/, 'the home page has no card for it');
      for (const file of pagesUnder(out)) {
        // A link within the site; a file in its repository can sit in a scenarios folder.
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="(?![a-z][a-z0-9+.-]*:)[^"]*scenarios\//, `${file} links into it`);
      }
      assert.match(readFileSync(join(out, 'api-reference', 'transcription-transcripts.html'), 'utf8'),
        /id="blueprint-hidden-sections">\["scenarios"\]/, 'a page that runs the mock knows which are hidden');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a site with a domain hidden', () => {
  it('has none of its pages, no menu item or home page card for it, and no link to it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    const outDir = join(dir, 'site');
    const site = { docs: discover(buildDir).map(load), config: hiding('decision-support'), configDir: harnessDir, outDir };
    await quiet(() => siteFrom(site));
    try {
      // Its docs too: its doc and its decisions. Its package's other docs, such
      // as a pattern, are the blueprint's, under the Docs at the menu's end.
      const left = pagesUnder(outDir).filter((file) => /decision[-_]support/.test(file) && !file.includes('/docs/contracts-decision-support/patterns/'));
      assert.deepEqual(left, [], 'none of its pages');
      assert.doesNotMatch(readFileSync(join(outDir, 'index.html'), 'utf8'), /domain_decision_support/, 'no card on the home page');
      for (const file of pagesUnder(outDir)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="(?![a-z]+:)(?![^"]*\/patterns\/)[^"]*decision[-_]support[^"]*\.html/, `${file} links to it`);
      }
      assert.ok(existsSync(join(outDir, 'api-reference', 'transcription-transcripts.html')), 'the other domains are there');
      await assert.rejects(siteFrom({ ...site, config: hiding('nowhere') }),
        /hides nowhere \(autogenerate: domains\), but the set has no domain nowhere/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a site with a resource hidden', () => {
  it('has no page or row for it, and no link to it, but the rest of its domain', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    const outDir = join(dir, 'site');
    const site = { docs: discover(buildDir).map(load), config: hiding('platform/resources/metrics'), configDir: harnessDir, outDir };
    await quiet(() => siteFrom(site));
    try {
      assert.ok(!existsSync(join(outDir, 'api-reference', 'platform-metrics.html')), 'no page');
      assert.ok(existsSync(join(outDir, 'api-reference', 'platform-events.html')), 'the domain\'s other resources are there');
      assert.doesNotMatch(readFileSync(join(outDir, 'api-reference', 'platform.json'), 'utf8'), /Metrics/, 'not in its domain\'s Reference');
      assert.doesNotMatch(readFileSync(join(outDir, 'api-reference', 'platform-events.html'), 'utf8'), />Metrics</, 'nor in the menu');
      for (const file of pagesUnder(outDir)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="[^"]*platform-metrics\.html/, `${file} links to it`);
      }
      await assert.rejects(siteFrom({ ...site, config: hiding('platform/resources/nothing') }),
        /hides platform\/resources\/nothing \(autogenerate: domains\), but platform has no such resource\. Its resources: .*metrics/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a site with one domain's page hidden", () => {
  it('has no page or menu item for it in that domain, but has it in the others', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'explorer-hide-'));
    const outDir = join(dir, 'site');
    const site = { docs: discover(buildDir).map(load), config: hiding('intake/rules'), configDir: harnessDir, outDir };
    await quiet(() => siteFrom(site));
    try {
      assert.ok(!existsSync(join(outDir, 'rules-docs', 'intake-interviewFlags.html')), "intake's ruleset has no page");
      assert.ok(existsSync(join(outDir, 'rules-docs', 'eligibility-expeditedSnap.html')), "eligibility's does");
      // A package's details are a page of its domain's Administer docs, which its Docs page lists.
      assert.match(readFileSync(join(outDir, 'docs', 'contracts-transcription', 'administer', 'package-details.html'), 'utf8'), /<h2>Files<\/h2>/);
      assert.match(readFileSync(join(outDir, 'docs', 'contracts-transcription', 'transcription.html'), 'utf8'),
        /<h2>Administer<\/h2>[\s\S]*href="administer\/package-details\.html">Package details</);
      assert.doesNotMatch(readFileSync(join(outDir, 'context-map', 'domain_transcription.html'), 'utf8'), /Package details/);
      for (const file of pagesUnder(outDir)) {
        assert.doesNotMatch(readFileSync(file, 'utf8'), /href="[^"]*intake-interviewFlags\.html/, `${file} links to it`);
      }
      await assert.rejects(siteFrom({ ...site, config: hiding('intake/nothing') }), /hides intake\/nothing .*, but a domain has no nothing in the menu/);
      await assert.rejects(siteFrom({ ...site, config: hiding('intake/rules/nothing') }), /hides intake\/rules\/nothing .*, but intake's menu has no rules\/nothing/);
      await assert.rejects(siteFrom({ ...site, config: hiding('*/overview/package-details') }), /hides \*\/overview\/package-details .*, but no domain's menu has overview\/package-details/, 'with * too');
      await assert.rejects(siteFrom({ ...site, config: hiding('intake/rules/a/b') }), /goes only as deep as a domain's page and what's in it/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
