/**
 * The home page, each domain's overview, the docs and the playground, in a
 * browser: the cards go where the menu does, folds start closed and open in
 * place, a domain's docs page has one title, the Docs at the end of the menu
 * holds only the framework's docs, and the playground's guide links open
 * their guides.
 *
 * What to expect is read from the menu and the site's own lists
 * (docs/domains.json, docs/sections.json, scenarios/tours.json), so a
 * domain or doc added to the harness is checked without changing a test.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { explorer } from './site.js';

let site;
let home;
/** Each domain in the menu: its name, its overview's address, and its other pages as the menu lists them. */
let domains;
/** The Docs fold at the end of the menu: each item's label and address. */
let docsFold;

before(async () => {
  site = await explorer();
  home = await site.open('index.html');
  // Absolute addresses, so any page's links compare with them.
  ({ domains, docsFold } = await home.evaluate(() => {
    const folds = [...document.querySelectorAll('.site-menu > details.nav-domain')];
    const isDomain = (fold) => fold.querySelector(':scope > a')?.getAttribute('href').includes('context-map/');
    const domains = folds.filter(isDomain).map((fold) => {
      const [overview, ...rest] = [...fold.children].filter((child) => child.tagName !== 'SUMMARY');
      return {
        name: fold.querySelector(':scope > summary').textContent.trim(),
        overview: overview.href,
        // A sub-fold (Guides, Resources, Rules) is its first page; a link is itself.
        pages: rest.map((item) => item.tagName === 'DETAILS'
          ? { label: item.querySelector(':scope > summary').textContent.trim(), href: item.querySelector(':scope > a').href }
          : { label: item.textContent.trim(), href: item.href }),
      };
    });
    const docs = folds.find((fold) => !isDomain(fold));
    const docsFold = docs ? [...docs.querySelectorAll(':scope > a')].map((link) => ({ label: link.textContent.trim(), href: link.href })) : [];
    return { domains, docsFold };
  }));
});

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

/** Whether the site has the file an address names, leaving out its #fragment. */
const exists = async (page, href) => page.evaluate(async (url) => (await fetch(url.split('#')[0])).ok, href);

/** A page's cards: each one's name and address. */
// A card is a link, or holds one at its name, as a home page's do beside its ways in.
const cards = (page) => page.$$eval('main .link-card', (links) => links.map((link) => {
  const name = link.querySelector('.link-card-name');
  return { name: name.textContent.trim(), href: link.href ?? name.href };
}));

test("the home page has a card for each domain in the menu but Platform, which has a line of its own after them, each going to its overview", async () => {
  assert.ok(domains.length > 1, 'the menu lists the domains');
  const found = await cards(home);
  const others = domains.filter((domain) => !/domain_platform\.html$/.test(domain.overview));
  assert.deepEqual(found.map((card) => card.href).sort(), others.map((domain) => domain.overview).sort(), 'one card per domain, to its overview');
  assert.deepEqual(found.map((card) => card.name).sort(), others.map((domain) => domain.name).sort(), 'each card named for its domain');
  assert.match(await home.locator('main .home-shared a').evaluate((link) => link.href), /domain_platform\.html$/, "Platform's line goes to its overview");
  for (const card of found) assert.ok(await exists(home, card.href), `${card.name}'s overview exists`);
});

test("a site with no home page links shows its banner with no buttons, then only the domains' cards", async () => {
  // The harness sets no home.links; build-completes.test.js covers a site that does.
  assert.equal(await home.locator('main .home-hero h1').count(), 1, 'the banner, with its title');
  assert.equal(await home.locator('main .home-hero-button').count(), 0, 'no buttons');
  // The platform is on its own line under them, not a card.
  assert.equal(await home.locator('main .home-shared a').count(), 1, "the platform's line");
  assert.equal(await home.locator('main .link-card').count(), domains.length - 1, "a card for every other domain, and nothing else");
});

test("an overview shows its first paragraph, Show more opens the rest in place, and Show less folds it again", async () => {
  let checked = 0;
  for (const domain of domains) {
    const page = await site.open(domain.overview);
    const more = page.locator('#overview > details.more');
    if (await more.count() === 0) { await page.close(); continue; }
    checked++;
    assert.equal(await page.locator('#overview > p').first().isVisible(), true, `${domain.name}: the first paragraph shows`);
    assert.equal(await more.evaluate((details) => details.open), false, `${domain.name}: the rest starts folded`);
    const rest = more.locator(':scope > :not(summary)').first();
    assert.equal(await rest.isVisible(), false, `${domain.name}: the rest doesn't show`);
    const summary = more.locator(':scope > summary');
    assert.equal((await summary.innerText()).trim(), 'Show more', `${domain.name}: it says Show more`);
    await summary.click();
    assert.equal(await rest.isVisible(), true, `${domain.name}: Show more shows the rest`);
    assert.equal(await summary.isVisible(), false, `${domain.name}: and Show more goes, so it reads straight through`);
    assert.equal(page.url(), domain.overview, `${domain.name}: on the same page, not Docs`);
    const less = more.getByRole('button', { name: 'Show less', exact: true });
    assert.equal(await less.isVisible(), true, `${domain.name}: Show less is at the end`);
    await less.click();
    assert.equal(await rest.isVisible(), false, `${domain.name}: Show less folds the rest again`);
    assert.equal(await summary.isVisible(), true, `${domain.name}: and Show more is back`);
    assert.equal(await summary.evaluate((node) => node === document.activeElement), true, `${domain.name}: with the reader on it`);
    await page.close();
  }
  assert.ok(checked > 0, 'some overview has more to read');
});

test("an overview has a card for each of its domain's other pages, in the menu's order, going where the menu does", async () => {
  for (const domain of domains) {
    const page = await site.open(domain.overview);
    const found = await cards(page);
    assert.deepEqual(found, domain.pages.map(({ label, href }) => ({ name: label, href })), `${domain.name}: the menu's pages as cards`);
    for (const card of found) assert.ok(await exists(page, card.href), `${domain.name}: ${card.name}'s page exists`);
    await page.close();
  }
});

test("a domain's package details are a page of its Administer docs, not on its overview", async () => {
  let checked = 0;
  for (const domain of domains) {
    const overview = await site.open(domain.overview);
    assert.equal(await overview.locator('text=Package details').count(), 0, `${domain.name}: not on the overview`);
    await overview.close();
    const docs = domain.pages.find((each) => each.label === 'Docs')?.href;
    if (!docs) continue;
    const page = await site.open(docs);
    const link = page.locator('.prose a', { hasText: /^Package details$/ });
    if (await link.count()) {
      await link.click();
      await page.waitForLoadState();
      assert.ok(await page.locator('h2', { hasText: 'Files' }).count(), `${domain.name}: its package details list its files`);
      assert.equal(await page.locator('#sidebar a.nav-active').innerText(), 'Package details', `${domain.name}: the menu shows where it is`);
      checked++;
    }
    await page.close();
  }
  assert.ok(checked > 0, "some domain's Docs page links to its package details");
});

test("a domain's Docs page goes from the breadcrumbs to its doc's own title, with no Docs heading", async () => {
  const docsPages = domains.flatMap((domain) => domain.pages.filter((item) => item.label === 'Docs').map((item) => ({ domain, href: item.href })));
  assert.ok(docsPages.length > 0, 'some domain has Docs');
  for (const { domain, href } of docsPages) {
    const page = await site.open(href);
    const headings = await page.$$eval('main h1', (found) => found.map((heading) => heading.textContent.trim()));
    assert.equal(headings.length, 1, `${domain.name}: one title`);
    assert.notEqual(headings[0], 'Docs', `${domain.name}: the title is the doc's, not Docs`);
    const docsLabels = await page.$$eval('main :is(h1, h2, h3, .title-band *)', (found) => found.filter((el) => el.children.length === 0 && el.textContent.trim() === 'Docs').length);
    assert.equal(docsLabels, 0, `${domain.name}: Docs isn't repeated as a heading or label`);
    const crumbs = await page.$$eval('main .page-crumbs > :is(a, span:not(:empty))', (found) => found.map((crumb) => crumb.textContent.trim()).filter((text) => text !== '/'));
    assert.equal(crumbs.at(-1), 'Docs', `${domain.name}: the breadcrumbs end at Docs`);
    await page.close();
  }
});

test("the Docs at the end of the menu holds the framework's docs only; each domain's are under its own Docs", async () => {
  const docsIndex = new URL('docs/index.html', home.url()).href;
  const [byDomain, sections] = await home.evaluate(async (base) => Promise.all(
    ['docs/domains.json', 'docs/sections.json'].map(async (file) => (await fetch(new URL(file, base))).json())), home.url());
  const page = (path) => new URL(`docs/${path}`, home.url()).href;
  assert.deepEqual(docsFold, [
    { label: 'Overview', href: docsIndex },
    ...sections.map((section) => ({ label: section.label, href: page(section.page) })),
  ], 'Overview, then the sections');
  const domainDocs = new Set(Object.values(byDomain).flatMap((docs) => docs.pages.map(page)));
  const framework = sections.flatMap((section) => section.pages.map(page));
  assert.deepEqual(framework.filter((href) => domainDocs.has(href)), [], "no domain's doc is in a section");
  for (const domain of domains) {
    const key = new URL(domain.overview).pathname.match(/domain_(.+)\.html$/)[1].replaceAll('_', '-');
    const docs = domain.pages.find((item) => item.label === 'Docs');
    if (!byDomain[key]) { assert.equal(docs, undefined, `${domain.name}: no Docs without a doc`); continue; }
    assert.equal(docs?.href, page(byDomain[key].page), `${domain.name}: its Docs is its own doc`);
  }
});

test("the playground's guide links open the domain's guides", async () => {
  const tours = await home.evaluate(async (base) => (await fetch(new URL('scenarios/tours.json', base))).json(), home.url());
  const playgrounds = domains.flatMap((domain) => domain.pages.filter((item) => item.label === 'Playground').map((item) => ({ domain, href: item.href })));
  assert.ok(playgrounds.length > 0, 'some domain has a playground');
  for (const { domain, href } of playgrounds) {
    const page = await site.open(href);
    const links = await page.$$eval('.pg-step-by-step a', (found) => found.map((link) => ({ title: link.textContent.trim(), href: link.href })));
    assert.ok(links.length > 0, `${domain.name}: the playground links to its guides`);
    for (const link of links) {
      const url = new URL(link.href);
      assert.match(url.pathname, /\/scenarios\/[a-z0-9-]+\.html$/, `${link.title}: goes to the domain's Guides page`);
      const tour = decodeURIComponent(url.hash.replace(/^#tour=/, ''));
      assert.ok(tours.some((known) => known.path === tour && known.title === link.title), `${link.title}: a guide the site has`);
      const guide = await site.open(link.href);
      await guide.waitForSelector('#stage .wfsec');
      // The guide's title is drawn in the page's header band, which the scenarios page fills in.
      assert.equal((await guide.locator('.title-band h1').first().textContent()).trim(), link.title, `${link.title}: opens that guide`);
      await guide.close();
    }
    await page.close();
  }
});

test('on the transcription playground, Use your own file is a button that opens the file picker', async () => {
  const page = await site.open('playground/transcription.html');
  const own = page.getByRole('button', { name: 'Use your own file' });
  await own.waitFor();
  assert.equal(await page.getByRole('link', { name: 'Use your own file' }).count(), 0, 'not a link');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), own.click()]);
  assert.ok(chooser, 'the file picker opens');
  await page.close();
});

test('on the transcription playground, a typed conversation has a box to type in for each speaker, and a message sent shows', async () => {
  const page = await site.open('playground/transcription.html');
  await page.getByRole('button', { name: 'Typed' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  const boxes = page.locator('.pg-message input');
  await boxes.first().waitFor();
  assert.ok(await boxes.count() >= 2, 'a box for each speaker');
  await boxes.first().fill('Hello there');
  await page.locator('.pg-message').first().getByRole('button', { name: 'Send' }).click();
  await page.getByText('Hello there').first().waitFor();
  await page.close();
});
