/**
 * The Docs section: every package's docs/ folder, by section, each doc
 * rendered in the explorer's styles with its links rewritten.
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

  it('lists the sections by their README weight, then the domains, each folding, the current one open', () => {
    const menu = page('framework/guides/sets.html');
    const groups = [...menu.matchAll(/<summary><span class="nav-link nav-group">([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(groups, ['Getting started', 'Guides', 'Domains']);
    // A section's name folds it; its own page is first under it.
    assert.match(menu, /<details class="nav-section nav-fold" open><summary><span class="nav-link nav-group">Guides<\/span><\/summary><a class="nav-link nav-group-item" href="[^"]*guides\/README\.html"[^>]*>Overview</);
    assert.match(menu, /<details class="nav-section nav-fold"><summary><span class="nav-link nav-group">Getting started/);
  });

  it("orders a section's docs by weight, then title, and names a domain's doc for its domain", () => {
    const items = [...page('index.html').matchAll(/class="nav-link nav-group-item[^"]*" href="[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(items, ['Overview', 'Overview', 'Another', 'Overview', 'Contract Sets', 'Tickets', 'Z first', 'B second']);
  });

  it('puts a decision under the doc it comes from, in a Decisions group that folds, in number order', () => {
    const decision = page('tickets/decisions/tickets-0002-second.html');
    assert.match(decision, /<a [^>]*href="[^"]*tickets\.html"[^>]*>Tickets<\/a><details class="nav-subsection nav-fold" open><summary[^>]*><span class="nav-link nav-subgroup"[^>]*>Decisions<\/span><\/summary><a [^>]*>Z first<\/a><a [^>]*nav-active[^>]*>B second<\/a>/);
    assert.match(decision, /Tickets decision/);
    assert.match(decision, /<details class="nav-section nav-fold" open><summary><span class="nav-link nav-group">Domains/);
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

describe('docs.packages', () => {
  /** Two packages with docs, built with these settings for Docs. */
  function built(settings) {
    const dir = mkdtempSync(join(tmpdir(), 'package-docs-only-'));
    const framework = join(dir, 'framework');
    const tickets = join(dir, 'tickets');
    write(join(framework, 'docs', 'guides', 'sets.md'), '# Contract Sets\n');
    write(join(tickets, 'docs', 'tickets.md'), '# Tickets\n');
    const docs = [
      { type: 'package', package: '@example/framework', path: join(framework, 'blueprint.yaml'), relativePath: 'packages/@example/framework/blueprint.yaml' },
      { type: 'package', package: '@example/tickets', path: join(tickets, 'blueprint.yaml'), relativePath: 'packages/@example/tickets/blueprint.yaml' },
      { type: 'openapi', package: '@example/tickets', domain: 'tickets', path: join(tickets, 'tickets-openapi.yaml'), relativePath: 'packages/@example/tickets/tickets-openapi.yaml' },
    ];
    return { dir, run: () => build({ contentDir: join(dir, 'site'), docs, config: { name: 'Example', ...settings } }) };
  }

  it('shows only the packages it names', () => {
    const { dir, run } = built({ sections: { docs: { packages: ['@example/tickets'] } } });
    try {
      run();
      assert.ok(existsSync(join(dir, 'site', 'docs', 'tickets', 'tickets.html')));
      assert.ok(!existsSync(join(dir, 'site', 'docs', 'framework')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a name that is no package with docs, naming those there are', () => {
    const { dir, run } = built({ sections: { docs: { packages: ['@example/tickts'] } } });
    try {
      assert.throws(run, /sections\.docs\.packages @example\/tickts[\s\S]*@example\/framework, @example\/tickets/);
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
