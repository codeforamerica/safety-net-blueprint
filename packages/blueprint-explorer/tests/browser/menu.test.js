/**
 * The site's menu, in a browser: Home first, a fold for each domain with its
 * pages in a set order, folds that open and close in one click without
 * leaving the page, the Docs fold at the end, and breadcrumbs that follow
 * the menu.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildDir, explorerDir } from '@codeforamerica/blueprint-harness/paths.js';
import { explorer } from './site.js';

let site;

before(async () => { site = await explorer(); });

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

/** The order of a domain's pages in the menu. */
const DOMAIN_PAGES = ['Overview', 'Guides', 'Resources', 'Rules', 'Data dictionary', 'Playground', 'Docs'];

/** The menu as the page has it: each top item, and for a fold, what's in it, folds in it too. */
const menuOf = (page) => page.$$eval('.site-menu > *', (items) => {
  const own = (fold) => [...fold.children].filter((child) => !child.matches('summary, .nav-under'));
  const read = (item) => {
    if (item.matches('a')) return { link: item.textContent.trim(), href: item.getAttribute('href') };
    const heading = item.querySelector(':scope > summary > a');
    return {
      fold: item.querySelector(':scope > summary').textContent.trim(),
      href: heading?.getAttribute('href') ?? null,
      open: item.open,
      items: own(item).map(read),
    };
  };
  return items.map(read);
});

const RESOURCE = 'api-reference/transcription-transcription-sessions.html';

test('Home is the first item and goes home, as the site name in the top bar does', async () => {
  const page = await site.open(RESOURCE);
  const [first] = await menuOf(page);
  assert.equal(first.link, 'Home', 'Home first');
  assert.equal(first.href, '../index.html', 'to the home page');
  await page.locator('.site-bar > a').first().click();
  await page.waitForURL((url) => url.pathname === '/index.html');
  await page.close();
});

test("each domain is a fold, only the one you're on open, that opens and closes in one click without leaving the page", async () => {
  const page = await site.open(RESOURCE);
  const domains = (await menuOf(page)).filter((item) => item.fold && item.fold !== 'Docs');
  assert.ok(domains.length > 1, 'the harness has several domains');
  assert.deepEqual(domains.filter((domain) => domain.open).map((domain) => domain.fold), ['Transcription'], "only the page's own domain starts open");
  const url = page.url();
  const fold = page.locator('.site-menu > details.nav-domain', { hasText: 'Intake' }).first();
  await fold.locator(':scope > summary').click();
  assert.equal(await fold.evaluate((element) => element.open), true, 'one click opens it');
  await fold.locator(':scope > summary').click();
  assert.equal(await fold.evaluate((element) => element.open), false, 'one more closes it');
  assert.equal(page.url(), url, 'and the page stays');
  await page.close();
});

test("a domain's Guides, Resources and Rules start open, and each opens and closes on its own without leaving the page", async () => {
  const page = await site.open(RESOURCE);
  const transcription = (await menuOf(page)).find((item) => item.fold === 'Transcription');
  const subs = transcription.items.filter((item) => item.fold);
  assert.deepEqual(subs.map((sub) => sub.fold), ['Guides', 'Resources'], "transcription's folds");
  assert.ok(subs.every((sub) => sub.open), 'they start open');
  const url = page.url();
  for (const [index, name] of ['Guides', 'Resources'].entries()) {
    const sub = page.locator('.site-menu > details.nav-domain[open] > details.nav-sub').nth(index);
    await sub.locator(':scope > summary').click();
    assert.equal(await sub.evaluate((element) => element.open), false, `${name} closes in one click`);
    assert.equal(await page.locator('.site-menu > details.nav-domain[open] > details.nav-sub[open]').count(), 1, `only ${name} closes`);
    await sub.locator(':scope > summary').click();
    assert.equal(await sub.evaluate((element) => element.open), true, `${name} opens again`);
  }
  assert.equal(page.url(), url, 'and the page stays');
  await page.close();
});

test("a domain's pages come in one order, with no Events, and under Resources its resources and, under Registries, its registries", async () => {
  const page = await site.open(RESOURCE);
  const menu = await menuOf(page);
  let nested = 0;
  for (const domain of menu.filter((item) => item.fold && item.fold !== 'Docs')) {
    const names = domain.items.map((item) => item.fold ?? item.link);
    for (const name of names) assert.ok(DOMAIN_PAGES.includes(name), `${domain.fold}: ${name} is one of a domain's pages`);
    assert.deepEqual(names, DOMAIN_PAGES.filter((name) => names.includes(name)), `${domain.fold}: its pages in order`);
    assert.equal(names[0], 'Overview', `${domain.fold}: Overview first`);
    const resources = domain.items.find((item) => item.fold === 'Resources');
    if (!resources) continue;
    for (const resource of resources.items) {
      if (resource.items) {
        nested += 1;
        assert.equal(resource.fold, 'Registries', `${domain.fold}: the one fold under Resources is Registries`);
        assert.equal(resource, resources.items.at(-1), `${domain.fold}: Registries comes after its resources`);
        for (const registry of resource.items) assert.match(registry.href, /^\.\.\/api-reference\/.*-registry\.html$/, `${domain.fold}: ${registry.link} is a registry's page`);
        continue;
      }
      assert.match(resource.href, /^\.\.\/api-reference\//, `${domain.fold}: ${resource.link} is a resource's page`);
      assert.doesNotMatch(resource.href, /-registry\.html$/, `${domain.fold}: ${resource.link} isn't a registry`);
    }
  }
  assert.ok(nested > 1, "the harness's registries are under Registries in more than one domain");
  // The platform's is the Registries API's own page, with its registries under it.
  const platform = menu.find((item) => item.fold === 'Platform');
  const registries = platform.items.find((item) => item.fold === 'Resources').items.find((item) => item.fold === 'Registries');
  assert.equal(registries.href, '../api-reference/platform-registries.html', "the platform's Registries is the Registries API's page");
  assert.ok(registries.items.some((item) => item.link === 'Problems'), 'with its registries under it');
  await page.close();
});

test('Rules lists each ruleset by name, even a domain with one, and a rules page has no menu of its own', async () => {
  const page = await site.open('rules-docs/eligibility-expeditedSnap.html');
  const eligibility = (await menuOf(page)).find((item) => item.fold === 'Eligibility');
  const rules = eligibility.items.find((item) => item.fold === 'Rules');
  assert.ok(rules, 'eligibility has a Rules fold');
  assert.equal(rules.open, true, 'it starts open');
  assert.deepEqual(rules.items.map((item) => item.link), ['Expedited snap'], 'its one ruleset, by name');
  assert.equal(await page.locator('.site-menu .nav-under a').count(), 0, 'the rules page puts nothing of its own under it');
  for (const name of ['Every fact', 'Outputs']) assert.equal(await page.locator('#sidebar a', { hasText: name }).count(), 0, `no ${name} in the menu`);
  await page.close();
});

test('there is no All domains group, and no page that lists every domain\'s pages of one kind', async () => {
  const page = await site.open(RESOURCE);
  assert.equal(await page.locator('#sidebar', { hasText: 'All domains' }).count(), 0, 'no All domains');
  await page.close();
  for (const list of ['api-reference', 'rules-docs', 'data-dictionaries', 'event-catalog', 'context-map', 'playground']) {
    assert.equal(existsSync(join(explorerDir, list, 'index.html')), false, `no ${list}/index.html`);
  }
});

test("a page of the site's own that the menu doesn't name isn't in it, and still loads", async () => {
  const home = await site.open('index.html');
  assert.equal(await home.locator('#sidebar a[href*="fake-sign-in"]').count(), 0, 'not in the menu');
  await home.close();
  const page = await site.open('explorer/pages/fake-sign-in.html');
  assert.equal(await page.locator('h1').textContent(), 'Fake sign-in', 'its page loads');
  await page.close();
});

test("an overview's menu item has nothing under it, such as a list of the page's own sections", async () => {
  const page = await site.open('context-map/domain_platform.html');
  const current = page.locator('.site-menu a[aria-current="page"]');
  assert.equal(await current.textContent(), 'Overview', 'Overview is the current item');
  assert.equal(await page.locator('.site-menu .nav-under a').count(), 0, 'nothing under it');
  assert.equal(await page.locator('#sidebar a', { hasText: /^APIs$/ }).count(), 0, 'no APIs item');
  await page.close();
});

test('Docs is the last fold: Overview first, then its sections; one click closes it', async () => {
  const page = await site.open('docs/index.html');
  const menu = await menuOf(page);
  const docs = menu.at(-1);
  assert.equal(docs.fold, 'Docs', 'the last item is Docs');
  assert.equal(docs.open, true, "it's open on its own page");
  assert.equal(docs.items[0].link, 'Overview', 'Overview first');
  assert.match(docs.items[0].href, /(^|\/)docs\/index\.html$/, 'its overview');
  assert.ok(docs.items.length > 1, 'then its sections');
  const fold = page.locator('.site-menu > details.nav-domain').last();
  await fold.locator(':scope > summary').click();
  assert.equal(await fold.evaluate((element) => element.open), false, 'one click closes it');
  await page.close();
});

test('a doc the settings hide is left out: no page, and not on its section\'s page', async () => {
  // Registries' blank doc, there only for this, hidden by the harness's menu settings (docs: guides/hidden-doc).
  assert.ok(existsSync(join(buildDir, 'packages/@codeforamerica/blueprint-harness-registries/docs/guides/hidden-doc.md')), 'the build has the doc');
  assert.equal(existsSync(join(explorerDir, 'docs/blueprint-harness-registries/guides/hidden-doc.html')), false, 'the site has no page for it');
  const page = await site.open('docs/blueprint-core/guides/README.html');
  assert.ok(await page.locator('#content a').count() > 0, "the Guides section's page lists its docs");
  assert.equal(await page.getByText('Hidden doc').count(), 0, 'but not the hidden one');
  const sections = await page.evaluate(async () => (await fetch('../../sections.json')).json());
  assert.equal(sections.flatMap((section) => section.pages).filter((path) => path.includes('hidden-doc')).length, 0, "and the docs' sections don't name it");
  await page.close();
});

test("a domain's Docs page shows its doc's own title, and its decisions in a fold that opens and closes", async () => {
  const page = await site.open('docs/contracts-transcription/transcription.html');
  assert.deepEqual(await page.locator('h1').allTextContents(), ['Transcription'], "the doc's own title, once");
  assert.equal(await page.locator('#content h2', { hasText: /^Docs$/ }).count(), 0, 'no Docs heading of its own');
  const decisions = page.locator('.nav-under details', { has: page.locator(':scope > summary', { hasText: 'Decisions' }) });
  assert.equal(await decisions.count(), 1, 'a Decisions fold under Docs');
  assert.ok(await decisions.locator('a').count() > 0, 'with the decisions in it');
  const opened = await decisions.evaluate((element) => element.open);
  await decisions.locator(':scope > summary').click();
  assert.equal(await decisions.evaluate((element) => element.open), !opened, 'one click opens or closes it');
  await decisions.locator(':scope > summary').click();
  assert.equal(await decisions.evaluate((element) => element.open), opened, 'and one more turns it back');
  await page.close();
});

test("breadcrumbs follow the menu: the site, the domain, the fold's name as plain text, then the page", async () => {
  const page = await site.open(RESOURCE);
  const crumbs = await page.$$eval('.page-crumbs > a, .page-crumbs > span', (all) => all
    .filter((crumb) => crumb.textContent.trim() !== '/')
    .map((crumb) => ({ text: crumb.textContent.trim(), href: crumb.getAttribute('href') })));
  const brand = await page.locator('.site-bar > a').first().textContent();
  assert.deepEqual(crumbs, [
    { text: brand, href: '../index.html' },
    { text: 'Transcription', href: '../context-map/domain_transcription.html' },
    { text: 'Resources', href: null },
    { text: 'Transcription sessions', href: null },
  ]);
  await page.close();
});
