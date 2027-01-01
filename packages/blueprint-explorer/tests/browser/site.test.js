/**
 * What holds on every page of the site, in a browser: links that go
 * somewhere, in the same tab; Back and Forward; the environment picker;
 * text that can be read on its background; breadcrumbs inside the page; and
 * no errors.
 *
 * Links are read from the built files, which hold every link and target
 * except those a page draws itself: a guide's steps, which are checked on the
 * loaded guide, and a rules page's views of one output, checked by opening
 * them.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir, explorerDir } from '@codeforamerica/blueprint-harness/paths.js';
import { explorer } from './site.js';

let site;

before(async () => { site = await explorer(); });

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

const unescape = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>');

/** Every page the site has, as paths from its root. */
const pages = readdirSync(explorerDir, { recursive: true })
  .map((file) => file.split('\\').join('/'))
  .filter((file) => file.endsWith('.html'));

/** Each page's ids and its links, from its file. */
const built = new Map(pages.map((path) => {
  // A page's scripts write links too, but only as text until they run: those a page draws are checked loaded, below.
  const html = readFileSync(join(explorerDir, path), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');
  const ids = new Set([...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => unescape(id)));
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map(([, attributes]) => ({
    href: unescape(attributes.match(/\bhref="([^"]*)"/)?.[1] ?? ''),
    blank: /\btarget="_blank"/.test(attributes),
  }));
  return [path, { ids, links }];
}));

/** The guides the site has: tours.json lists them. */
const tours = JSON.parse(readFileSync(join(explorerDir, 'scenarios/tours.json'), 'utf8')).map((tour) => tour.path);
/** Each guide's sections, by its path: what a link's section= can name. */
const sectionsOf = new Map(discover(buildDir).map(load).filter((doc) => doc.type === 'arazzo')
  .map((doc) => [doc.relativePath, new Set((doc.content.workflows ?? []).map((workflow) => workflow.workflowId))]));

/** Each guide's address, as the home page links to it. */
const guides = [...new Set(built.get('index.html').links.map((link) => link.href).filter((href) => href.includes('#tour=')))];

/** A link that leaves the site, or isn't a place at all. */
const outside = (href) => /^[a-z][a-z0-9+.-]*:/i.test(href);

/**
 * What's wrong with an in-site link from a page, or nothing: its page has
 * to be built, and its place on that page there. A rules page's
 * #output-NAME and #all-facts are views, which `views` collects to open.
 */
function problem(from, href, views) {
  const [path, hash = ''] = href.split('#');
  const target = path ? posix.normalize(posix.join(posix.dirname(from), path)) : from;
  if (!built.has(target)) return 'goes to a page the site has no file for';
  const place = decodeURIComponent(hash);
  if (!place) return null;
  if (hash.startsWith('tour=')) {
    const asked = new URLSearchParams(hash);
    if (!tours.includes(asked.get('tour'))) return 'names a guide the site has no tour for';
    return !asked.has('section') || sectionsOf.get(asked.get('tour'))?.has(asked.get('section')) ? null : 'names a section its guide has no workflow for';
  }
  if (target.startsWith('rules-docs/') && (place === 'all-facts' || place.startsWith('output-'))) { views.add(`${target}#${hash}`); return null; }
  return built.get(target).ids.has(place) ? null : 'goes to a place its page has no id for';
}

test('every link in the site goes to a page it has, and a place on that page, in the same tab', async () => {
  const wrong = [];
  const views = new Set();
  const check = (from, links) => {
    for (const { href, blank } of links) {
      if (outside(href)) continue;
      if (!href || href === '#') { wrong.push(`${from}: a link with nowhere to go (${JSON.stringify(href)})`); continue; }
      const why = problem(from, href, views);
      if (why) wrong.push(`${from}: ${href} ${why}`);
      if (blank) wrong.push(`${from}: ${href} opens a new tab`);
    }
  };
  for (const [path, { links }] of built) check(path, links);

  // A guide draws its steps, and their links, when it's opened.
  assert.ok(guides.length > 0, 'the home page links to guides');
  for (const guide of guides) {
    const page = await site.open(guide);
    await page.waitForSelector('#stage .wfsec');
    const path = guide.split('#')[0];
    const links = await page.$$eval('#stage a[href]', (all) => all.map((a) => ({ href: a.getAttribute('href'), blank: a.target === '_blank' })));
    assert.ok(links.length > 0, `${guide}: the guide has links`);
    check(path, links);
    await page.close();
  }
  assert.deepEqual(wrong, [], 'every link goes somewhere the site has');

  // A rules page's view of one output opens when its link is followed: Show all appears, to go back.
  assert.ok(views.size > 0, 'the rules pages link to their outputs');
  for (const view of views) {
    const page = await site.open(view);
    const showAll = page.locator('a.rules-view[href="#all-facts"]');
    if (view.endsWith('#all-facts')) assert.equal(await showAll.isVisible(), false, `${view}: the whole graph shows, with no Show all`);
    else assert.equal(await showAll.isVisible(), true, `${view}: opens that output's graph, with Show all to go back`);
    await page.close();
  }
});

test('a link to a place on the same page, and Back, return the page to where it was', async () => {
  const page = await site.open('api-reference/transcription-transcription-sessions.html');
  const link = page.locator('a.schema-name[href$="#fields"]').first();
  // It's in a call's row, which opens to show it.
  await link.evaluate((a) => { for (let d = a.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; });
  await link.scrollIntoViewIfNeeded();
  const content = page.locator('#content');
  const before = await content.evaluate((element) => element.scrollTop);
  await link.click();
  await page.waitForURL(/#fields$/);
  const at = await content.evaluate((element) => element.scrollTop);
  assert.notEqual(at, before, 'the page scrolls to the fields');
  await page.goBack();
  await page.waitForURL((url) => !url.hash);
  assert.ok(Math.abs(await content.evaluate((element) => element.scrollTop) - before) <= 2, 'Back returns to where the link was');
  await page.goForward();
  await page.waitForURL(/#fields$/);
  assert.ok(Math.abs(await content.evaluate((element) => element.scrollTop) - at) <= 2, 'Forward returns to the fields');
  await page.close();
});

test('a link to another page, and Back, return to the page it was on', async () => {
  const page = await site.open('api-reference/transcription-transcription-sessions.html');
  const start = page.url();
  const link = page.locator('#content a[href^="transcription-transcripts.html#event-"]').first();
  await link.evaluate((a) => { for (let d = a.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; });
  const href = await link.getAttribute('href');
  await link.click();
  await page.waitForURL((url) => url.pathname.endsWith('/transcription-transcripts.html'));
  const place = decodeURIComponent(href.split('#')[1]);
  assert.equal(await page.locator(`[id="${place}"]`).count(), 1, 'it lands on the row it names');
  await page.goBack();
  await page.waitForURL(start);
  assert.equal(page.url(), start, 'Back returns to the first page');
  await page.close();
});

test("the top bar's environment picker lists every environment, and picking one changes where every call is sent", async () => {
  const page = await site.open('api-reference/transcription-transcription-sessions.html');
  const picker = page.locator('.site-bar #environment-picker');
  await picker.waitFor();
  const listed = await page.evaluate(() => globalThis.BlueprintExplorer.environments.map((environment) => environment.name));
  assert.ok(listed.length > 1, 'the harness has more than one environment');
  assert.deepEqual(await picker.locator('option').evaluateAll((options) => options.map((option) => option.value)), listed, 'the picker lists them, in order');
  const curls = () => page.$$eval('#content pre, #content code', (all) => all.map((element) => element.textContent).filter((text) => text.startsWith('curl ')));
  const before = await curls();
  assert.ok(before.length > 0, 'the page has calls to send');
  await picker.selectOption('dev-localhost');
  await page.waitForFunction(() => [...document.querySelectorAll('#content pre, #content code')].some((element) => element.textContent.includes('http://localhost:1080/')));
  const after = await curls();
  assert.equal(after.length, before.length, 'the same calls');
  for (const curl of after) assert.match(curl, /'http:\/\/localhost:1080\//, 'every call goes to the picked environment');
  await page.close();
});

/** Every visible piece of text in these parts of a page whose color is too close to its background's. */
const unreadable = (page, selector) => page.evaluate((selector) => {
  const rgb = (color) => (color.match(/[\d.]+/g) ?? []).map(Number);
  const luminance = ([r, g, b]) => {
    const linear = (value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const background = (element) => {
    for (let at = element; at; at = at.parentElement) {
      const [r, g, b, a = 1] = rgb(getComputedStyle(at).backgroundColor);
      if (a > 0.5) return [r, g, b];
    }
    return [255, 255, 255];
  };
  const found = [];
  for (const part of document.querySelectorAll(selector)) {
    for (const element of [part, ...part.querySelectorAll('*')]) {
      const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
      if (!own || !element.getClientRects().length || getComputedStyle(element).visibility === 'hidden') continue;
      const [a, b] = [luminance(rgb(getComputedStyle(element).color)), luminance(background(element))];
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (contrast < 3) found.push(`${element.textContent.trim().slice(0, 40)} (${contrast.toFixed(1)}:1)`);
    }
  }
  return found;
}, selector);

test("the menu and the top bar's text can be read on their backgrounds", async () => {
  for (const path of ['api-reference/transcription-transcription-sessions.html', 'rules-docs/eligibility-expeditedSnap.html', guides[0]]) {
    const page = await site.open(path);
    await page.locator('.site-bar #environment-picker').waitFor();
    await page.evaluate(() => { for (const details of document.querySelectorAll('#sidebar details, #site-nav details')) details.open = true; });
    assert.deepEqual(await unreadable(page, '.site-bar, #sidebar, #site-nav'), [], `${path}: no text is too close to its background's color`);
    await page.close();
  }
});

test('breadcrumbs sit inside the page beside the menu, and a page-kind label on its own line above the title', async () => {
  for (const path of ['api-reference/transcription-transcription-sessions.html', 'context-map/domain_transcription.html', 'docs/contracts-transcription/transcription.html', guides[0]]) {
    const page = await site.open(path);
    const crumbs = page.locator('.page-crumbs').first();
    await crumbs.waitFor();
    const box = await crumbs.evaluate((element) => {
      const own = element.getBoundingClientRect();
      // Most pages' menu is #sidebar; a guide's, with its own layout, #site-nav.
      const menu = document.querySelector('#sidebar, #site-nav').getBoundingClientRect();
      return { left: own.left, right: own.right, menuRight: menu.right, width: innerWidth, clipped: element.scrollWidth > element.clientWidth };
    });
    assert.ok(box.left >= box.menuRight, `${path}: the breadcrumbs are right of the menu`);
    assert.ok(box.right <= box.width && !box.clipped, `${path}: the breadcrumbs aren't cut off`);
    await page.close();
  }
  const overview = await site.open('context-map/domain_platform.html');
  const [label, title] = await overview.evaluate(() => [document.querySelector('.title-band > span').getBoundingClientRect().bottom, document.querySelector('.title-band h1').getBoundingClientRect().top]);
  assert.ok(label <= title, "Platform's overview says what kind of domain it is on a line above its title");
  await overview.close();
});
