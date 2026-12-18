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
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discover, load } from '@codeforamerica/blueprint-core';

const here = dirname(fileURLToPath(import.meta.url));
const generator = resolve(here, '../../generators/site.js');

/** Two domains, as writeContracts takes them. */
const TWO_DOMAINS = [['intake', { '/applications': { get: { responses: {} } } }], ['platform', {}]];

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
  name: 'Fixture',
  domains: [],
};

/** Every file under a directory, as paths relative to it. */
function filesUnder(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full, base) : [relative(base, full)];
  });
}

/**
 * Build a site from a contract set with these domains, the way a build does.
 *
 * @param {Array<[string, object]>} domains - As writeContracts takes them
 * @param {Record<string, string>} [files] - More files of the set, by path
 * @returns {{ contentDir: string, output: string }} Where it wrote the site, and what it said
 */
function buildSite(domains, files = {}) {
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
    cwd: resolve(here, '../..'), encoding: 'utf8', input: JSON.stringify({ docs, extracts: {}, settings: SETTINGS }), maxBuffer: 1024 ** 3,
  });
  if (run.status !== 0) throw new Error(run.stderr);
  for (const { path, content, encoding } of JSON.parse(run.stdout)) {
    mkdirSync(dirname(join(contentDir, path)), { recursive: true });
    writeFileSync(join(contentDir, path), encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  }
  return { contentDir, output: run.stderr };
}

/** Links in the site's pages to pages it doesn't have. */
function danglingLinks(contentDir) {
  const dangling = [];
  for (const page of filesUnder(contentDir).filter(f => f.endsWith('.html'))) {
    const html = readFileSync(join(contentDir, page), 'utf8');
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^(https?:|mailto:|#|data:)/.test(href)) continue;
      const target = resolve(dirname(join(contentDir, page)), href.split('#')[0]);
      if (!existsSync(target)) dangling.push(`${page} → ${href}`);
    }
  }
  return dangling;
}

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
    assert.match(output, /skipping state-machine-docs/);
  });

  it('writes an API reference describing the domains it was given', () => {
    const html = readFileSync(join(contentDir, 'api-reference', 'index.html'), 'utf8');

    assert.match(html, /for 2 contract domains/);
  });

  it('leaves no link pointing at a page that was not written', () => {
    assert.deepEqual(danglingLinks(contentDir), []);
  });

  it('draws every domain the contracts declare, and only those', () => {
    // The home page maps the contexts.
    const overview = readFileSync(join(contentDir, 'index.html'), 'utf8');

    assert.match(overview, /Intake/);
    assert.match(overview, /Platform/);
    assert.doesNotMatch(overview, /Appeals|Benefits/);
  });
});

describe('the explorer build of a set with one context', () => {
  let contentDir;

  before(() => {
    // A registry no annotation cites, as a list other contracts use is.
    ({ contentDir } = buildSite(TWO_DOMAINS.slice(0, 1), {
      'domains/intake/intake-registry-offices.yaml': '$schema: https://blueprint.codeforamerica.org/core/schemas/registry-schema.yaml\ndomain: intake\ntype: offices\nentries:\n  north: { description: The north office. }\n',
    }));
  });

  after(() => {
    if (contentDir) rmSync(resolve(contentDir, '..'), { recursive: true, force: true });
  });

  it('opens on the context, with no map to choose it from', () => {
    assert.match(readFileSync(join(contentDir, 'index.html'), 'utf8'), /url=context-map\/domain_intake\.html/);
  });

  it("brands the context's overview as the home page, with the site's header and footer", () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');

    assert.match(overview, />Fixture Explorer</);
    assert.match(overview, /href="https:\/\/example\.test\/fixture"[^>]*>Fixture</);
  });

  it('has no lists across contexts, which its own tabs cover', () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');

    assert.ok(!existsSync(join(contentDir, 'api-reference/index.html')));
    assert.ok(!existsSync(join(contentDir, 'event-catalog/index.html')));
    const siteBar = overview.match(/<nav class="site-tabs"[\s\S]*?<\/nav>/)[0];
    assert.doesNotMatch(siteBar, />(Contexts|APIs|Events)<\/a>/);
    assert.doesNotMatch(overview, /Relationships|Other contexts/);
  });

  it("lists the context's registries, though no annotation cites them", () => {
    const overview = readFileSync(join(contentDir, 'context-map/domain_intake.html'), 'utf8');
    const registry = readFileSync(join(contentDir, 'annotations-explorer/intake-offices.html'), 'utf8');

    assert.match(overview.match(/<nav class="site-tabs"[\s\S]*?<\/nav>/)[0], />Registries<\/a>/);
    assert.match(registry, /The north office\./);
    assert.doesNotMatch(registry, /unused|No usages found/);
  });

  it("keeps the context's tabs on the site's own pages, with none current", () => {
    const registries = readFileSync(join(contentDir, 'annotations-explorer/index.html'), 'utf8');
    const contextRow = registries.match(/<nav class="context-tabs"[\s\S]*?<\/nav>/)?.[0];

    assert.ok(contextRow, 'the Registries page has no row of the context\'s tabs');
    assert.match(contextRow, /href="\.\.\/api-reference\/intake\.html"[^>]*>Reference</);
    assert.doesNotMatch(contextRow, /aria-current/);
    assert.match(registries.match(/<nav class="site-tabs"[\s\S]*?<\/nav>/)[0], /aria-current="page"[^>]*>Registries</);
  });

  it('leaves no link pointing at a page that was not written', () => {
    assert.deepEqual(danglingLinks(contentDir), []);
  });
});
