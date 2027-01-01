import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { breadcrumb } from '../../../src/lib/html.js';
import { twoColumnPage } from '../../../src/lib/layout.js';
import { addSiteMenu, DOMAIN_CARDS } from '../../../src/lib/site-menu.js';

/** A built site with these pages, each laid out as the explorer's pages are, with its own menu. */
function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'site-menu-'));
  for (const [page, { crumbs = [], heading = '' } = {}] of Object.entries(pages)) {
    mkdirSync(join(dir, page, '..'), { recursive: true });
    writeFileSync(join(dir, page), twoColumnPage({
      title: page,
      breadcrumbs: crumbs,
      headerHtml: '',
      navHtml: `<a class="nav-link" href="#own">Own menu of ${page}</a>`,
      mainHtml: heading ? `<h1>${heading}</h1>` : '',
    }));
  }
  return dir;
}

/** A domain's reference list, as the API reference writes it beside its pages, with a resource and a registry. */
function reference(dir) {
  writeFileSync(join(dir, 'api-reference', 'intake.json'), JSON.stringify([
    { label: 'Applications', page: 'api-reference/intake-applications.html' },
    { label: 'Registries', children: [{ label: 'Offices', page: 'api-reference/intake-offices-registry.html' }] },
  ]));
  writeFileSync(join(dir, 'api-reference', 'intake-offices-registry.html'), '');
}

/** A domain's Scenarios page, offering one scenario, as try-it/build.js writes it. */
function guides(dir) {
  mkdirSync(join(dir, 'scenarios'), { recursive: true });
  writeFileSync(join(dir, 'scenarios', 'tours.json'), JSON.stringify([{ path: 'scenarios/apply.arazzo.yaml', title: 'Applying' }]));
  writeFileSync(join(dir, 'scenarios', 'intake.html'), `<script type="application/json" id="page-config">${JSON.stringify({ only: ['scenarios/apply.arazzo.yaml'] })}</script>`);
}

/** The Docs' sections, as package-docs.js lists them beside its docs: Guides, with one guide. */
function docsSections(dir) {
  writeFileSync(join(dir, 'docs', 'sections.json'), JSON.stringify([{ label: 'Guides', page: 'guide.html', pages: ['guide.html'] }]));
}

const read = (dir, page) => readFileSync(join(dir, page), 'utf8');
const menuOf = (html) => html.match(/<div class="site-menu">[\s\S]*?<!-- \/site menu -->/)[0];
/** A site's settings, its menu the domains and Docs. */
const SETTINGS = { name: 'Test', menu: [{ autogenerate: 'domains' }, { autogenerate: 'docs' }] };
const DOMAINS = [{ id: 'intake', label: 'Intake' }, { id: 'platform', label: 'Platform' }, { id: 'appeals', label: 'Appeals' }];

describe('addSiteMenu', () => {
  it("lists what the settings' menu names, in its order: the site's own pages, the set's domains, the platform last, Docs, and a group", () => {
    const dir = site({
      'index.html': {},
      'pages/getting-started.html': { heading: 'Getting started' },
      'pages/help/limits.html': { heading: 'Rate limits' },
      'context-map/domain_intake.html': {}, 'context-map/domain_appeals.html': {}, 'context-map/domain_platform.html': {},
      'docs/index.html': {},
    });
    docsSections(dir);
    addSiteMenu(dir, DOMAINS, { ...SETTINGS, pages: 'pages', menu: ['getting-started', { autogenerate: 'domains' }, { autogenerate: 'docs' }, { label: 'Help', items: ['help/limits'] }] });

    // The site's menu, from a page with no item of its own, without the page's own menu after it.
    const siteMenu = menuOf(read(dir, 'docs/index.html')).split('<div class="nav-apart">')[0];
    // Its items, not a domain's pages folded under its name.
    const labels = [...siteMenu.replace(/<\/summary>[\s\S]*?<\/details>/g, '</summary></details>')
      .matchAll(/>([^<>]+)<\/(?:a|div|span)>/g)].map(([, label]) => label);
    assert.deepEqual(labels, ['Home', 'Getting started', 'Intake', 'Appeals', 'Platform', 'Docs', 'Help', 'Rate limits']);
  });

  it("lists a domain's pages in the order a reader goes through them, each item one kind of page, its guides, resources and rulesets each in a fold, open, and the domain open only on one of its pages", () => {
    const dir = site({
      'index.html': {},
      'context-map/domain_intake.html': {}, 'api-reference/intake-applications.html': {},
      'rules-docs/intake-screening.html': {}, 'rules-docs/intake-flags.html': {},
      'data-dictionaries/intake.html': {}, 'playground/intake.html': {}, 'context-map/domain_appeals.html': {},
    });
    reference(dir);
    guides(dir);
    addSiteMenu(dir, DOMAINS, SETTINGS);

    const menu = menuOf(read(dir, 'api-reference/intake-applications.html'));
    const intake = menu.split('nav-group">Intake')[1].split('<details class="nav-fold nav-domain"')[0];
    // Its items, not the page's own menu under the one it's on.
    const items = [...intake.matchAll(/href="([^"#][^"]*)"|nav-(?:group|sub)-item">([^<]+)<\/span><\/summary>/g)].map(([, href, fold]) => href ?? fold);
    assert.deepEqual(items, ['../context-map/domain_intake.html', 'Guides', '../scenarios/intake.html#tour=scenarios%2Fapply.arazzo.yaml',
      'Resources', '../api-reference/intake-applications.html', 'Registries', '../api-reference/intake-offices-registry.html',
      'Rules', '../rules-docs/intake-flags.html', '../rules-docs/intake-screening.html',
      '../data-dictionaries/intake.html', '../playground/intake.html']);
    assert.match(intake, /<details class="nav-fold nav-sub" open><summary><span class="nav-link nav-group-item">Resources</);
    // A registry under Registries, a fold in Resources.
    assert.match(intake, /<summary><span class="nav-link nav-sub-item">Registries<\/span><\/summary><a class="nav-link nav-sub-item" href="\.\.\/api-reference\/intake-offices-registry\.html">Offices<\/a>/);
    assert.match(menu, /<details class="nav-fold nav-domain" open><summary><span class="nav-link nav-group">Intake</);
    assert.match(menu, /<details class="nav-fold nav-domain"><summary><span class="nav-link nav-group">Appeals</);
    assert.doesNotMatch(menuOf(read(dir, 'index.html')), /nav-domain" open/);
  });

  it("marks the page it's on, with the page's own menu under it", () => {
    const dir = site({ 'context-map/domain_intake.html': {}, 'api-reference/intake-applications.html': {} });
    reference(dir);
    addSiteMenu(dir, DOMAINS, SETTINGS);

    assert.match(menuOf(read(dir, 'api-reference/intake-applications.html')),
      /aria-current="page">Applications<\/a><div class="nav-under"><!-- page menu --><div class="page-nav"><a class="nav-link" href="#own">Own menu of api-reference\/intake-applications\.html<\/a>/);
  });

  it("keeps the page's own menu when it runs again, as a portal does", () => {
    const dir = site({ 'context-map/domain_intake.html': {}, 'api-reference/intake-applications.html': {} });
    reference(dir);
    addSiteMenu(dir, DOMAINS, SETTINGS);
    addSiteMenu(dir, DOMAINS, SETTINGS);

    const html = read(dir, 'api-reference/intake-applications.html');
    assert.equal(html.match(/Own menu of/g).length, 1);
    assert.match(menuOf(html), /aria-current="page">Applications<\/a><div class="nav-under"><!-- page menu -->/);
  });

  it("gives every page but home breadcrumbs from home, through its domain and fold", () => {
    const dir = site({
      'index.html': {},
      'context-map/domain_intake.html': {},
      'api-reference/intake-applications.html': {},
      'docs/index.html': {},
      'docs/guide.html': { crumbs: [{ label: 'Docs', href: 'index.html' }, { label: 'Guide' }] },
      'docs/other.html': {},
    });
    reference(dir);
    docsSections(dir);
    addSiteMenu(dir, DOMAINS, SETTINGS);

    // A page in a fold has the fold's name in the way back, as text: the fold isn't a page.
    assert.match(read(dir, 'api-reference/intake-applications.html'), /<a href="\.\.\/index\.html">Test<\/a>[\s\S]*?<a href="\.\.\/context-map\/domain_intake\.html">Intake<\/a>[\s\S]*?<span>Resources<\/span>[\s\S]*?<span>Applications<\/span>/);
    // From where the menu has it, when the page gives none.
    assert.match(read(dir, 'docs/index.html'), /class="page-crumbs"[^>]*><a href="\.\.\/index\.html">Test<\/a>[\s\S]*?<span>Docs<\/span>/);
    // Its own, after the site.
    assert.match(read(dir, 'docs/guide.html'), /<a href="\.\.\/index\.html">Test<\/a><span[^>]*>\/<\/span><!-- \/home crumb --><a href="index\.html">Docs<\/a>/);
    assert.doesNotMatch(read(dir, 'index.html'), /class="page-crumbs"/);
  });

  it('lists Home first, always, and the Docs as a fold: its page as Overview, then its sections, open on one of its pages', () => {
    const dir = site({ 'index.html': {}, 'docs/index.html': {}, 'docs/guide.html': {} });
    docsSections(dir);
    addSiteMenu(dir, DOMAINS, { ...SETTINGS, menu: [{ autogenerate: 'docs' }] });
    const home = menuOf(read(dir, 'index.html'));
    assert.match(home, /<a class="nav-link nav-top nav-current" href="index\.html"[^>]*>Home<\/a>[\s\S]*?<\/div><details class="nav-fold nav-domain"><summary><span class="nav-link nav-group">Docs<\/span><\/summary><a [^>]*href="docs\/index\.html"[^>]*>Overview<\/a><a [^>]*href="docs\/guide\.html"[^>]*>Guides<\/a><\/details>/);
    const guide = read(dir, 'docs/guide.html');
    assert.match(menuOf(guide), /<details class="nav-fold nav-domain" open><summary><span class="nav-link nav-group">Docs<\/span><\/summary>[\s\S]*nav-current" href="\.\.\/docs\/guide\.html"[^>]*>Guides</);
    assert.match(guide, /<a href="\.\.\/index\.html">Test<\/a>[\s\S]*?<a href="\.\.\/docs\/index\.html">Docs<\/a><span[^>]*>\/<\/span><span>Guides<\/span>/, 'its way back through the Docs');
  });

  it("gives a domain's overview a card for each of its other pages, a fold's opening its first and naming them all, another saying what it holds", () => {
    const dir = site({
      'context-map/domain_intake.html': {},
      'api-reference/intake-applications.html': {},
      'docs/intake/intake.html': {},
      'docs/intake/use/following.html': {},
      'docs/intake/administer/architecture.html': {},
    });
    reference(dir);
    guides(dir);
    // Its docs, as the Docs section lists each domain's beside its docs: a use doc, and one for whoever runs it.
    writeFileSync(join(dir, 'docs', 'domains.json'), JSON.stringify({ intake: { page: 'intake/intake.html',
      pages: ['intake/intake.html', 'intake/administer/architecture.html'], use: [{ label: 'Following an application', page: 'intake/use/following.html' }] } }));
    const page = join(dir, 'context-map', 'domain_intake.html');
    writeFileSync(page, read(dir, 'context-map/domain_intake.html').replace('</body>', `${DOMAIN_CARDS}</body>`));
    addSiteMenu(dir, DOMAINS, SETTINGS);

    const html = read(dir, 'context-map/domain_intake.html');
    const cards = [...html.matchAll(/<a class="link-card" href="([^"]+)"><span class="link-card-name">([^<]+)<\/span>(?:<span class="link-card-about">([^<]+)<\/span>)?/g)].map(([, href, name, about]) => [name, href, about ?? '']);
    assert.deepEqual(cards, [
      ['Guides', '../scenarios/intake.html#tour=scenarios%2Fapply.arazzo.yaml', 'Each task, step by step, with the calls it makes.'],
      ['Resources', '../api-reference/intake-applications.html', 'Every call, by the record it works on, with Try it.'],
      ['Docs', '../docs/intake/intake.html', "Setting it up and extending it."],
    ]);
    const started = html.match(/<section id="get-started"[\s\S]*?<\/section>/)?.[0] ?? '';
    assert.match(started, /Follow a guide, step by step: <a href="\.\.\/scenarios\/intake\.html#tour=scenarios%2Fapply\.arazzo\.yaml">Applying<\/a>\./, 'Get started names its step-by-step guides');
    assert.doesNotMatch(started, /Following an application/, 'not its use docs');
  });

  it("gives a domain no Docs when it has only its own doc, which its overview shows", () => {
    const dir = site({ 'context-map/domain_intake.html': {}, 'docs/intake/intake.html': {} });
    writeFileSync(join(dir, 'docs', 'domains.json'), JSON.stringify({ intake: { page: 'intake/intake.html', pages: ['intake/intake.html'], use: [] } }));
    addSiteMenu(dir, DOMAINS, SETTINGS);
    assert.doesNotMatch(menuOf(read(dir, 'context-map/domain_intake.html')), />Docs</);
  });

  it('lists a domain\'s one ruleset by its name under Rules, as it lists one resource under Resources', () => {
    const dir = site({ 'context-map/domain_intake.html': {}, 'rules-docs/intake-screening.html': {} });
    addSiteMenu(dir, DOMAINS, SETTINGS);

    const intake = menuOf(read(dir, 'context-map/domain_intake.html')).split('nav-group">Intake')[1];
    assert.match(intake, /nav-group-item">Rules<\/span><\/summary><a class="nav-link nav-sub-item" href="\.\.\/rules-docs\/intake-screening\.html">Screening<\/a>/);
  });

  it("leaves out of the menu a page of the site's own the menu doesn't name, which stays in the site", () => {
    const dir = site({ 'index.html': {}, 'pages/guide.html': { heading: 'Guide' }, 'pages/sign-in.html': { heading: 'Sign in' } });
    addSiteMenu(dir, DOMAINS, { ...SETTINGS, pages: 'pages', menu: ['guide', { autogenerate: 'domains' }] });

    const menu = menuOf(read(dir, 'index.html'));
    assert.match(menu, />Guide</);
    assert.doesNotMatch(menu, />Sign in</);
    assert.match(menuOf(read(dir, 'pages/sign-in.html')), />Guide</);
  });

  it('has a bar across the top with only the site, which goes home, and the place for the page\'s controls', () => {
    const dir = site({ 'index.html': {}, 'docs/index.html': {} });
    addSiteMenu(dir, DOMAINS, { ...SETTINGS, repository: 'https://example.test/repo' });

    const bar = read(dir, 'docs/index.html').match(/<nav class="site-bar"[\s\S]*?<\/nav>/)[0];
    assert.match(bar, /href="\.\.\/index\.html"[^>]*>Test<\/a>/);
    assert.match(bar, /class="page-controls"[^>]*><a href="https:\/\/example\.test\/repo"/);
    assert.equal(bar.match(/<a /g).length, 2);
  });

  it('leaves a breadcrumb trail written by the page in place, with the site first', () => {
    const page = breadcrumb([{ label: 'Scenarios' }]);
    assert.match(page, /<!-- home crumb --><!-- \/home crumb --><span>Scenarios<\/span>/);
  });
});
