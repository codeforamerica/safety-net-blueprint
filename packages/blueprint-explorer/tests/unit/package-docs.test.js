/**
 * The Docs section: every package's docs/ folder, each doc rendered in the
 * explorer's styles with its links rewritten. A domain's doc and its
 * decisions are its own, under its Docs; the rest are by section, under the
 * Docs at the menu's end, when the menu has them built.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { build, frontMatter } from '../../src/package-docs.js';
import { headingId, renderMarkdown } from '../../src/lib/site-pages.js';
import { pagesUnder } from '../../src/lib/paths.js';

/** Write a file, its folders first. */
function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

describe('the Docs section', () => {
  let dir;
  let site;
  const page = (path) => readFileSync(join(site, 'docs', path), 'utf8');

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'package-docs-'));
    site = join(dir, 'site');
    const framework = join(dir, 'framework');
    const tickets = join(dir, 'tickets');
    write(join(framework, 'docs', 'guides', 'README.md'), '---\ntitle: Guides\nweight: 20\n---\n\n# Guides\n\nHow to do one task.\n');
    write(join(framework, 'docs', 'getting-started', 'README.md'), '---\ntitle: Getting started\nweight: 10\n---\n\n# Getting started\n\nStart with [the overview](overview.md), then the [sets guide](../guides/sets.md#settings).\n');
    write(join(framework, 'docs', 'getting-started', 'overview.md'), '---\ndescription: "What it is."\nweight: 10\n---\n\n# Overview\n\nRead about [tickets](../../../tickets/docs/tickets.md) and the [schema](../../schemas/thing.yaml).\n');
    write(join(framework, 'docs', 'getting-started', 'another.md'), '---\ndescription: "Comes after the overview."\n---\n\n# Another\n\nSee [nothing](missing.md).\n');
    write(join(framework, 'docs', 'guides', 'sets.md'), '---\ndescription: "Set one up."\n---\n\n# Contract Sets\n\n## Settings\n\n![flow](images/flow.png)\n');
    write(join(framework, 'docs', 'guides', 'images', 'flow.png'), 'png');
    write(join(tickets, 'docs', 'decisions', 'tickets-0002-second.md'), '---\ndescription: "The second."\nstatus: accepted\n---\n\n# B second\n');
    write(join(tickets, 'docs', 'decisions', 'tickets-0001-first.md'), '---\ndescription: "The first."\nstatus: accepted\n---\n\n# Z first\n');
    write(join(tickets, 'docs', 'tickets.md'), '---\ndescription: "The tickets domain."\n---\n\n# Tickets\n\nBack to [sets](../../framework/docs/guides/sets.md).\n');
    const repository = (folder) => ({ url: 'https://github.com/example/repo', path: `packages/${folder}/blueprint.yaml` });
    const docs = [
      { type: 'package', package: '@example/framework', path: join(framework, 'blueprint.yaml'), relativePath: 'packages/@example/framework/blueprint.yaml', repository: repository('framework') },
      { type: 'package', package: '@example/tickets', path: join(tickets, 'blueprint.yaml'), relativePath: 'packages/@example/tickets/blueprint.yaml', repository: repository('tickets') },
      { type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(tickets, 'tickets-openapi.yaml'), relativePath: 'packages/@example/tickets/tickets-openapi.yaml' },
    ];
    build({ contentDir: site, docs, config: { name: 'Example' } });
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it("lists the sections by their README weight, with their pages, for the site's menu, and no domain's docs", () => {
    assert.deepEqual(JSON.parse(page('sections.json')), [
      { label: 'Getting started', page: 'framework/getting-started/README.html', pages: ['framework/getting-started/README.html', 'framework/getting-started/overview.html', 'framework/getting-started/another.html'] },
      { label: 'Guides', page: 'framework/guides/README.html', pages: ['framework/guides/README.html', 'framework/guides/sets.html'] },
    ]);
  });

  it("gives a doc its section's docs as its own menu, its section's page first, then by weight, then title", () => {
    const menu = page('framework/getting-started/another.html');
    const groups = [...menu.matchAll(/<summary><span class="nav-link nav-group">([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(groups, ['Getting started'], 'only its own section');
    const items = [...menu.matchAll(/class="nav-link nav-group-item[^"]*" href="[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(items, ['Overview', 'Overview', 'Another']);
  });

  it("makes a domain's doc and its decisions its own, the decisions its doc's menu, in number order", () => {
    const decision = page('tickets/decisions/tickets-0002-second.html');
    assert.match(decision, /<details class="nav-section nav-fold" open><summary><span class="nav-link nav-group">Decisions<\/span><\/summary><a [^>]*>Z first<\/a><a [^>]*nav-active[^>]*>B second<\/a>/);
    assert.match(decision, /Tickets decision/);
    assert.doesNotMatch(decision, /nav-group">Guides/, 'not the blueprint\'s docs');
    assert.deepEqual(JSON.parse(page('domains.json')), { tickets: { page: 'tickets/tickets.html', pages: ['tickets/tickets.html', 'tickets/administer/package-details.html', 'tickets/decisions/tickets-0001-first.html', 'tickets/decisions/tickets-0002-second.html'], use: [] } });
  });

  it("shows a doc's description under its title, not its front matter", () => {
    const overview = page('framework/getting-started/overview.html');
    assert.match(overview, /What it is\./);
    assert.doesNotMatch(overview, /weight: 10/);
  });

  it("lists a section's docs on its README page, each with its description", () => {
    assert.match(page('framework/getting-started/README.html'), /<a href="another.html">Another<\/a><\/td><td>Comes after the overview\.<\/td>/);
  });

  it('opens another package\'s doc here, a file that isn\'t a doc in its repository, and leaves a link to nothing as text', () => {
    const overview = page('framework/getting-started/overview.html');
    assert.match(overview, /<a href="\.\.\/\.\.\/tickets\/tickets\.html">tickets<\/a>/);
    assert.match(overview, /href="https:\/\/github\.com\/example\/repo\/blob\/HEAD\/packages\/framework\/schemas\/thing\.yaml"/);
    assert.match(page('framework/getting-started/another.html'), /See nothing\./);
  });

  it("writes the links in a section's page from the Docs home when it's shown there", () => {
    assert.match(page('index.html'), /<a href="framework\/guides\/sets\.html#settings">sets guide<\/a>/);
  });

  it('copies what a doc shows beside it, such as an image', () => {
    assert.ok(existsSync(join(site, 'docs', 'framework', 'guides', 'images', 'flow.png')));
  });

  it('leads every link on every page to a page, and an anchor to a heading, that exists', () => {
    const broken = [];
    for (const file of pagesUnder(join(site, 'docs'))) {
      for (const [, href] of readFileSync(file, 'utf8').matchAll(/<a href="([^"]*)"/g)) {
        if (/^[a-z]+:/.test(href)) continue;
        const [path, anchor] = href.split('#');
        const target = path ? posix.join(posix.dirname(file), path) : file;
        if (!existsSync(target)) broken.push(`${file}: ${href}`);
        else if (anchor && !readFileSync(target, 'utf8').includes(`id="${anchor}"`)) broken.push(`${file}: ${href}`);
      }
    }
    assert.deepEqual(broken, []);
  });
});

describe('a package with several domains', () => {
  it('has one Package details page, which each domain links to', () => {
    const dir = mkdtempSync(join(tmpdir(), 'package-docs-domains-'));
    try {
      const desk = join(dir, 'desk');
      write(join(desk, 'docs', 'tickets.md'), '# Tickets\n');
      write(join(desk, 'docs', 'queues.md'), '# Queues\n');
      const docs = [
        { type: 'package', package: '@example/desk', path: join(desk, 'blueprint.yaml'), relativePath: 'packages/@example/desk/blueprint.yaml' },
        { type: 'openapi', package: '@example/desk', domain: 'tickets', path: join(desk, 'tickets-openapi.yaml'), relativePath: 'packages/@example/desk/tickets-openapi.yaml' },
        { type: 'openapi', package: '@example/desk', domain: 'queues', path: join(desk, 'queues-openapi.yaml'), relativePath: 'packages/@example/desk/queues-openapi.yaml' },
      ];
      build({ contentDir: join(dir, 'site'), docs, config: { name: 'Example' } });
      const domains = JSON.parse(readFileSync(join(dir, 'site', 'docs', 'domains.json'), 'utf8'));
      assert.ok(domains.tickets.pages.includes('desk/administer/package-details.html'));
      assert.ok(domains.queues.pages.includes('desk/administer/package-details.html'));
      assert.ok(existsSync(join(dir, 'site', 'docs', 'desk', 'administer', 'package-details.html')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a link to an API contract", () => {
  let dir;
  let tickets;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'package-docs-contracts-'));
    const site = join(dir, 'site');
    tickets = join(dir, 'tickets');
    write(join(tickets, 'docs', 'tickets.md'), [
      '# Tickets\n',
      'One resource: [queues](../queues-openapi.yaml).',
      'Several, by anchor: [comments](../tickets-openapi.yaml#comments).',
      'Several, no anchor: [tickets](../tickets-openapi.yaml).',
      'An adapter: [adapter](../tickets-adapter-openapi.yaml).\n',
    ].join('\n'));
    const repository = (path) => ({ url: 'https://github.com/example/repo', path });
    const api = (file, tags, extra = {}) => ({ type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(tickets, file), repository: repository(`packages/tickets/${file}`),
      content: { info: { 'x-domain': 'tickets' }, paths: Object.fromEntries(tags.map((tag) => [`/${tag.toLowerCase()}`, { get: { tags: [tag] } }])) }, ...extra });
    const docs = [
      { type: 'package', package: '@example/tickets', path: join(tickets, 'blueprint.yaml'), repository: repository('packages/tickets/blueprint.yaml') },
      api('queues-openapi.yaml', ['Queues']),
      api('tickets-openapi.yaml', ['Tickets', 'Comments']),
      api('tickets-adapter-openapi.yaml', ['Streaming'], { adapter: true }),
    ];
    build({ contentDir: site, docs, config: { name: 'Example' } });
    tickets = readFileSync(join(site, 'docs', 'tickets', 'tickets.html'), 'utf8');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it("opens its only resource's page in the API reference", () => {
    assert.match(tickets, /<a href="\.\.\/\.\.\/api-reference\/tickets-queues\.html">queues<\/a>/);
  });

  it('opens the page of the resource its anchor names, when it has several', () => {
    assert.match(tickets, /<a href="\.\.\/\.\.\/api-reference\/tickets-comments\.html">comments<\/a>/);
  });

  it("opens one with several and no anchor, or one the API reference doesn't show, such as an adapter, in its repository", () => {
    assert.match(tickets, /href="https:\/\/github\.com\/example\/repo\/blob\/HEAD\/packages\/tickets\/tickets-openapi\.yaml">tickets</);
    assert.match(tickets, /href="https:\/\/github\.com\/example\/repo\/blob\/HEAD\/packages\/tickets\/tickets-adapter-openapi\.yaml">adapter</);
  });
});

describe('the docs a menu shows', () => {
  /** A framework's docs and a domain's, built with this menu. */
  function built(menu) {
    const dir = mkdtempSync(join(tmpdir(), 'package-docs-menu-'));
    const framework = join(dir, 'framework');
    const tickets = join(dir, 'tickets');
    write(join(framework, 'docs', 'guides', 'sets.md'), '# Contract Sets\n');
    write(join(framework, 'docs', 'guides', 'types.md'), '# Contract Types\n');
    write(join(framework, 'docs', 'patterns', 'adapter.md'), '# Adapter\n');
    write(join(tickets, 'docs', 'tickets.md'), '# Tickets\n\nSee [sets](../../framework/docs/guides/sets.md) and [the first](decisions/tickets-0001-first.md).\n');
    write(join(tickets, 'docs', 'decisions', 'tickets-0001-first.md'), '# First\n');
    const repository = (folder) => ({ url: 'https://github.com/example/repo', path: `packages/${folder}/blueprint.yaml` });
    const docs = [
      { type: 'package', package: '@example/framework', path: join(framework, 'blueprint.yaml'), relativePath: 'packages/@example/framework/blueprint.yaml', repository: repository('framework') },
      { type: 'package', package: '@example/tickets', path: join(tickets, 'blueprint.yaml'), relativePath: 'packages/@example/tickets/blueprint.yaml', repository: repository('tickets') },
      { type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(tickets, 'tickets-openapi.yaml'), relativePath: 'packages/@example/tickets/tickets-openapi.yaml' },
    ];
    const site = join(dir, 'site', 'docs');
    return { dir, site, run: () => build({ contentDir: join(dir, 'site'), docs, config: { name: 'Example', menu } }) };
  }

  it("without docs in the menu, has each domain's and no others, a link to one it doesn't have going to its repository", () => {
    const { dir, site, run } = built([{ autogenerate: 'domains' }]);
    try {
      run();
      assert.ok(existsSync(join(site, 'tickets', 'tickets.html')));
      assert.ok(existsSync(join(site, 'tickets', 'decisions', 'tickets-0001-first.html')));
      assert.ok(!existsSync(join(site, 'framework')) || !pagesUnder(join(site, 'framework')).length, 'no docs of the framework');
      assert.ok(!existsSync(join(site, 'index.html')), 'and no Docs page');
      assert.match(readFileSync(join(site, 'tickets', 'tickets.html'), 'utf8'), /href="https:\/\/github\.com\/example\/repo\/blob\/HEAD\/packages\/framework\/docs\/guides\/sets\.md"/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("leaves out what its hide paths name: every domain's decisions, a section, a doc in one", () => {
    const { dir, site, run } = built([{ autogenerate: 'domains', hide: ['*/docs/decisions'] }, { autogenerate: 'docs', hide: ['patterns', 'guides/contract-types'] }]);
    try {
      run();
      assert.ok(existsSync(join(site, 'tickets', 'tickets.html')));
      assert.ok(!existsSync(join(site, 'tickets', 'decisions', 'tickets-0001-first.html')), 'no decisions');
      assert.match(readFileSync(join(site, 'tickets', 'tickets.html'), 'utf8'), /href="https:\/\/github\.com\/example\/repo\/blob\/HEAD\/packages\/tickets\/docs\/decisions\/tickets-0001-first\.md"/, 'a link to one goes to its repository');
      assert.ok(existsSync(join(site, 'framework', 'guides', 'sets.html')));
      assert.ok(!existsSync(join(site, 'framework', 'guides', 'types.html')), 'not the doc it names');
      assert.ok(!existsSync(join(site, 'framework', 'patterns', 'adapter.html')), 'nor the section');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stops at a docs hide path that names nothing, naming what there is', () => {
    const { dir, run } = built([{ autogenerate: 'docs', hide: ['guide'] }]);
    try {
      assert.throws(run, /hides guide \(autogenerate: docs\), but Docs has no section guide\. Its sections: guides, patterns/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a domain's folders: use, administer, extend and decisions", () => {
  /** A domain's docs in every folder, built with this menu. */
  function built(menu) {
    const dir = mkdtempSync(join(tmpdir(), 'package-docs-folders-'));
    const tickets = join(dir, 'tickets');
    write(join(tickets, 'docs', 'tickets.md'), '# Tickets\n');
    write(join(tickets, 'docs', 'use', 'following-a-ticket.md'), '---\ndescription: "Follow one."\n---\n\n# Following a ticket\n');
    write(join(tickets, 'docs', 'administer', 'architecture.md'), '# Architecture\n');
    write(join(tickets, 'docs', 'extend', 'adapter.md'), '# Adapter\n');
    write(join(tickets, 'docs', 'decisions', 'tickets-0001-first.md'), '# First\n');
    const docs = [
      { type: 'package', package: '@example/tickets', path: join(tickets, 'blueprint.yaml'), relativePath: 'packages/@example/tickets/blueprint.yaml' },
      { type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(tickets, 'tickets-openapi.yaml'), relativePath: 'packages/@example/tickets/tickets-openapi.yaml' },
    ];
    const site = join(dir, 'site', 'docs');
    build({ contentDir: join(dir, 'site'), docs, config: { name: 'Example', menu } });
    return { dir, site };
  }

  it("are the domain's: use with its guides, the rest under its Docs, a fold each in that order, all open but the decisions, each page labeled by its folder", () => {
    const { dir, site } = built(null);
    try {
      const doc = readFileSync(join(site, 'tickets', 'tickets.html'), 'utf8');
      const folds = [...doc.matchAll(/<details class="nav-section nav-fold"( open)?><summary><span class="nav-link nav-group">([^<]*)</g)].map((m) => `${m[2]}${m[1] ? ' (open)' : ''}`);
      assert.deepEqual(folds, ['Administer (open)', 'Extend (open)', 'Decisions']);
      assert.deepEqual([...doc.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]).slice(0, 2), ['Administer', 'Extend'], 'its page lists those docs, but its decisions');
      assert.match(readFileSync(join(site, 'tickets', 'use', 'following-a-ticket.html'), 'utf8'), /Tickets guide/);
      assert.match(readFileSync(join(site, 'tickets', 'decisions', 'tickets-0001-first.html'), 'utf8'), /Tickets decision/);
      const listed = JSON.parse(readFileSync(join(site, 'domains.json'), 'utf8')).tickets;
      assert.deepEqual(listed.pages, ['tickets/tickets.html', 'tickets/administer/architecture.html', 'tickets/administer/package-details.html', 'tickets/extend/adapter.html', 'tickets/decisions/tickets-0001-first.html']);
      assert.deepEqual(listed.use, [{ label: 'Following a ticket', page: 'tickets/use/following-a-ticket.html' }]);
      assert.ok(!existsSync(join(site, 'sections.json')) || !JSON.parse(readFileSync(join(site, 'sections.json'), 'utf8')).some((found) => /Use|Administer|Extend/.test(found.label)), 'and not sections of the Docs');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('each leave out by its hide path', () => {
    const { dir, site } = built([{ autogenerate: 'domains', hide: ['*/docs/administer', '*/docs/extend', 'tickets/docs/decisions'] }]);
    try {
      assert.ok(existsSync(join(site, 'tickets', 'use', 'following-a-ticket.html')));
      for (const gone of ['administer/architecture.html', 'extend/adapter.html', 'decisions/tickets-0001-first.html']) {
        assert.ok(!existsSync(join(site, 'tickets', gone)), `no ${gone}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('numbered docs', () => {
  it("without the doc they come from, group under the name before their number, named for their domain", () => {
    const dir = mkdtempSync(join(tmpdir(), 'package-docs-numbered-'));
    try {
      const pkg = join(dir, 'tickets');
      write(join(pkg, 'docs', 'decisions', 'tickets-0002-second.md'), '---\ndescription: "The second."\n---\n\n# A second\n');
      write(join(pkg, 'docs', 'decisions', 'tickets-0001-first.md'), '---\ndescription: "The first."\n---\n\n# Z first\n');
      build({ contentDir: join(dir, 'site'), config: { name: 'Example' }, docs: [
        { type: 'package', package: '@example/tickets', path: join(pkg, 'blueprint.yaml'), relativePath: 'packages/@example/tickets/blueprint.yaml' },
        { type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(pkg, 'tickets-openapi.yaml'), relativePath: 'packages/@example/tickets/tickets-openapi.yaml' },
      ] });
      const menu = readFileSync(join(dir, 'site', 'docs', 'tickets', 'decisions', 'tickets-0002-second.html'), 'utf8');
      assert.match(menu, /<details class="nav-subsection nav-fold" open><summary><span class="nav-link nav-subgroup"[^>]*>Tickets<\/span><\/summary><a [^>]*>Z first<\/a><a [^>]*nav-active[^>]*>A second<\/a>/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('headings', () => {
  it('get the anchor GitHub gives them, a repeated one numbered', () => {
    assert.equal(headingId('Decision 1: OAuth scope granularity'), 'decision-1-oauth-scope-granularity');
    assert.equal(headingId('The `x-api` field'), 'the-x-api-field');
    const html = renderMarkdown('## Settings\n\n## Settings\n');
    assert.match(html, /<h2 id="settings">Settings<\/h2>\s*<h2 id="settings-1">Settings<\/h2>/);
  });
});

describe('frontMatter', () => {
  it('reads the block at the top of a doc and leaves the rest', () => {
    assert.deepEqual(frontMatter('---\ntitle: Guides\nweight: 20\n---\n\n# Guides\n'), { meta: { title: 'Guides', weight: 20 }, markdown: '\n# Guides\n' });
    assert.deepEqual(frontMatter('# No front matter\n'), { meta: {}, markdown: '# No front matter\n' });
  });
});
