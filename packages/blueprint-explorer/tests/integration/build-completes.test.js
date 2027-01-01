/**
 * The explorer build has to finish, and what it writes has to be reachable.
 *
 * A tool that found nothing to document used to end the build by calling
 * `process.exit(0)` — in-process, so it took every later tool with it, and
 * with a success status, so the build script, the pre-push hook and preflight
 * all recorded a pass. The published site kept an API reference reading "0
 * contract domains" for five weeks and nothing reported a problem.
 *
 * So these run the explorer's site generator the way a build does, as a
 * child process given the set as JSON, against a contract set that gives
 * several tools nothing to do, and write the files it returns.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, load } from '@codeforamerica/blueprint-core';
import { brokenLinks } from '../../src/lib/site-pages.js';

const here = dirname(fileURLToPath(import.meta.url));
const generator = resolve(here, '../../generators/site.js');

/** Two domains and the framework's platform, as writeContracts takes them. */
const TWO_DOMAINS = [['intake', { '/applications': { get: { responses: {} } } }], ['appeals', {}], ['platform', {}]];

/** One domain and the framework's platform, as every set has. */
const ONE_DOMAIN = TWO_DOMAINS.filter(([domain]) => domain !== 'appeals');

/** A contract set with these domains, no rule graphs and no state machines. */
function writeContracts(dir, domains) {
  for (const [domain, paths] of domains) {
    const domainDir = join(dir, 'domains', domain);
    mkdirSync(domainDir, { recursive: true });
    writeFileSync(join(domainDir, `${domain}-openapi.yaml`), [
      'openapi: 3.1.0',
      'info:',
      `  title: ${domain} API`,
      '  version: 1.0.0',
      `  x-domain: ${domain}`,
      `paths: ${JSON.stringify(paths)}`,
      'components:',
      '  schemas:',
      '    Thing: { type: object }',
      '    ThingList: { type: object }',
      '',
    ].join('\n'));
  }
}

/** The set's settings for the explorer. */
const SETTINGS = {
  brand: { name: 'Fixture' },
  menu: [{ autogenerate: 'domains' }, { autogenerate: 'docs' }],
};


/**
 * Build a site from a contract set with these domains, the way a build does.
 *
 * @param {Array<[string, object]>} domains - As writeContracts takes them
 * @param {Record<string, string>} [files] - More files of the set, by path
 * @param {object} [settings] - More of the Explorer's settings
 * @returns {{ contentDir: string, output: string }} Where it wrote the site, and what it said
 */
function buildSite(domains, files = {}, settings = {}) {
  const root = mkdtempSync(join(tmpdir(), 'explorer-build-'));
  const contractsDir = join(root, 'contracts');
  const contentDir = join(root, 'content');
  mkdirSync(contractsDir, { recursive: true });
  writeContracts(contractsDir, domains);
  for (const [path, content] of Object.entries(files)) writeFileSync(join(contractsDir, path), content);
  // It stands in for a build, which the explorer is given, so it has a
  // build's manifest, naming the set's repository as its package.json would,
  // and the set's blueprint.yaml, which the files its settings name are
  // relative to.
  mkdirSync(join(contractsDir, '.blueprint'));
  writeFileSync(join(contractsDir, '.blueprint/manifest.yaml'), 'packages:\n  - folder: .\n    repository: { url: "https://example.test/fixture", directory: "" }\n    sources: [domains]\n');
  writeFileSync(join(contractsDir, 'blueprint.yaml'), 'sources: [domains]\n');
  const docs = discover(contractsDir).map(load);

  // What it says it did goes to stderr, as progress does; stdout is the files.
  const run = spawnSync(process.execPath, [generator], {
    cwd: resolve(here, '../..'), encoding: 'utf8', input: JSON.stringify({ docs, extracts: {}, settings: { ...SETTINGS, ...settings } }), maxBuffer: 1024 ** 3,
  });
  if (run.status !== 0) throw new Error(run.stderr);
  for (const { path, content, encoding } of JSON.parse(run.stdout)) {
    mkdirSync(dirname(join(contentDir, path)), { recursive: true });
    writeFileSync(join(contentDir, path), encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  }
  return { contentDir, output: run.stderr };
}

/** Links in the site's pages to pages it doesn't have. */
const danglingLinks = (contentDir) => brokenLinks(contentDir);

describe('the explorer build', () => {
  let contentDir;
  let output;

  before(() => {
    ({ contentDir, output } = buildSite(TWO_DOMAINS));
  });

  after(() => {
    if (contentDir) rmSync(resolve(contentDir, '..'), { recursive: true, force: true });
  });

  it('reaches the end when a tool has nothing to document', () => {
    // The hub is built last, so its presence is the proof the build ran out.
    assert.ok(existsSync(join(contentDir, 'index.html')), 'the hub was never written');
  });

  it('says what it skipped rather than stopping', () => {
    assert.match(output, /skipping rules-docs/);
  });

  it('writes an API reference for each domain it was given, and no list across them', () => {
    assert.ok(existsSync(join(contentDir, 'api-reference', 'intake.json')));
    assert.ok(!existsSync(join(contentDir, 'api-reference', 'index.html')));
    assert.ok(!existsSync(join(contentDir, 'event-catalog', 'index.html')));
  });

  it('leaves no link pointing at a page that was not written', () => {
    assert.deepEqual(danglingLinks(contentDir), []);
  });

  /** The menu down the left of a page (lib/site-menu.js). */
  const menuOf = (html) => html.match(/<div class="site-menu">[\s\S]*?<!-- \/site menu -->/)[0];

  it("has a card on the home page for every domain the contracts declare, and only those, as the menu lists them, then a line for the platform", () => {
    const home = readFileSync(join(contentDir, 'index.html'), 'utf8');
    const cards = [...home.matchAll(/class="link-card-name"[^>]*>([^<]+)</g)].map(([, name]) => name);
    const domains = [...menuOf(home).matchAll(/class="nav-link nav-group"[^>]*>([^<]+)</g)].map(([, name]) => name);

    assert.deepEqual(cards, ['Appeals', 'Intake']);
    assert.deepEqual(domains, [...cards, 'Platform']);
    assert.match(home, /<p class="home-shared"><a href="context-map\/domain_platform\.html">Platform<\/a>/);
  });

  it("gives a domain's card on the home page its ways in: its first guide, playground and API reference, those it has", () => {
    const home = readFileSync(join(contentDir, 'index.html'), 'utf8');
    const intake = home.match(/<div class="link-card"><a class="link-card-name" href="context-map\/domain_intake\.html">Intake<\/a>[\s\S]*?<\/div>/)?.[0] ?? '';

    assert.match(intake, /<span class="link-card-links"><a href="api-reference\/intake-applications\.html">Resources<\/a><\/span>/);
  });

  it("opens a domain's pages in the menu only on its own pages, with the page marked and its resources under Resources", () => {
    const applications = menuOf(readFileSync(join(contentDir, 'api-reference/intake-applications.html'), 'utf8'));

    // A resource's page is in its domain's Resources, a fold with no page of its own, marked, with no list of its own calls.
    assert.match(applications, /<details class="nav-fold nav-sub" open><summary><span class="nav-link nav-group-item">Resources<\/span><\/summary>[\s\S]*?class="nav-link nav-sub-item nav-current" href="\.\.\/api-reference\/intake-applications\.html"[^>]*>Applications</);
    assert.doesNotMatch(applications, /href="#op-get-applications"/);
    assert.ok(!existsSync(join(contentDir, 'api-reference/intake.html')), 'Resources has no page of its own');
    assert.match(applications, /href="\.\.\/context-map\/domain_intake\.html">Overview</);
    assert.match(applications, /<details class="nav-fold nav-domain" open><summary><span class="nav-link nav-group">Intake</);
    assert.match(applications, /<details class="nav-fold nav-domain"><summary><span class="nav-link nav-group">Appeals</);
  });

  it("gives a domain's page its way back home and its name, and the home page no breadcrumbs", () => {
    const applications = readFileSync(join(contentDir, 'api-reference/intake-applications.html'), 'utf8');
    const home = readFileSync(join(contentDir, 'index.html'), 'utf8');

    assert.match(applications, /class="page-crumbs"[^>]*><a href="\.\.\/index\.html">Fixture<\/a>[\s\S]*?>Intake<\/a>[\s\S]*?<span>Resources<\/span>[\s\S]*?<span>Applications<\/span>/);
    assert.doesNotMatch(home, /class="page-crumbs"/);
  });

  it("gives each resource's page its API's name and version", () => {
    const applications = readFileSync(join(contentDir, 'api-reference/intake-applications.html'), 'utf8');

    assert.match(applications, /<p class="api-meta">intake API · Version 1\.0\.0<\/p>/);
  });
});

describe('the explorer build of a set with one context', () => {
  let contentDir;

  before(() => {
    // A registry no annotation cites, as a list other contracts use is.
    ({ contentDir } = buildSite(ONE_DOMAIN, {
      'domains/intake/intake-registry-offices.yaml': '$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml\ndomain: intake\ntype: offices\nentries:\n  north: { description: The north office. }\n',
    }));
  });

  after(() => {
    if (contentDir) rmSync(resolve(contentDir, '..'), { recursive: true, force: true });
  });

  /** The menu down the left of a page (lib/site-menu.js). */
  const menuOf = (html) => html.match(/<div class="site-menu">[\s\S]*?<!-- \/site menu -->/)[0];

  it('has a home page with a card for the context, under the site\'s header', () => {
    const home = readFileSync(join(contentDir, 'index.html'), 'utf8');

    assert.match(home, />Fixture Explorer</);
    assert.match(home, /class="link-card-name" href="context-map\/domain_intake\.html">Intake</);
  });

  it('has no lists across contexts, which its own pages cover', () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');

    assert.ok(!existsSync(join(contentDir, 'api-reference/index.html')));
    assert.ok(!existsSync(join(contentDir, 'event-catalog/index.html')));
    assert.doesNotMatch(menuOf(overview), /All domains/);
    assert.doesNotMatch(overview, /Context map|Other domains/);
  });

  it("doesn't count the platform as a second context, and lists it in the menu", () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');
    const platform = readFileSync(join(contentDir, 'context-map/domain_platform.html'), 'utf8');

    assert.match(menuOf(overview), /class="nav-link nav-group"[^>]*>Platform</);
    // The platform's pages open its items in the menu, with its own header.
    assert.match(menuOf(platform), /aria-current="page">Overview</);
    assert.match(platform, />Framework<\/span>/);
    assert.doesNotMatch(platform, /Other domains/);
  });

  it("lists the context's registries under Registries in its resources, though no annotation cites them", () => {
    const registry = readFileSync(join(contentDir, 'api-reference/intake-offices-registry.html'), 'utf8');

    assert.match(menuOf(registry), /Registries<\/span><\/summary><a class="nav-link nav-sub-item nav-current" href="\.\.\/api-reference\/intake-offices-registry\.html"[^>]*>Offices</);
    assert.match(registry, /The north office\./);
  });

  it('leaves no link pointing at a page that was not written', () => {
    assert.deepEqual(danglingLinks(contentDir), []);
  });
});

describe("a domain's overview", () => {
  let contentDir;

  before(() => {
    ({ contentDir } = buildSite(ONE_DOMAIN));
  });

  after(() => {
    if (contentDir) rmSync(resolve(contentDir, '..'), { recursive: true, force: true });
  });

  it('has no Package details for a domain of the set\'s own, which is in no package', () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');

    assert.doesNotMatch(overview, /id="package-details"|Lists your project adds to|Schemas it adds|id="files"/);
    assert.match(overview, /<title>Fixture — Intake<\/title>/);
  });
});

describe('the explorer build with home page links', () => {
  let contentDir;

  before(() => {
    ({ contentDir } = buildSite(ONE_DOMAIN, {}, { home: { links: [{ label: 'Getting started', href: 'pages/start.html' }, { label: 'Live demo', href: 'https://example.com/demo' }] } }));
  });

  after(() => {
    if (contentDir) rmSync(resolve(contentDir, '..'), { recursive: true, force: true });
  });

  it("shows them as buttons on the banner, the first the main one, then the domains' cards", () => {
    const home = readFileSync(join(contentDir, 'index.html'), 'utf8');
    assert.match(home, /<div class="home-hero-links"><a class="home-hero-button home-hero-main" href="pages\/start\.html">Getting started<\/a><a class="home-hero-button" href="https:\/\/example\.com\/demo">Live demo<\/a><\/div><\/section><div class="link-cards"><div class="link-card"><a class="link-card-name" href="context-map\/domain_intake\.html">/);
  });
});
