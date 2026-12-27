import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildSitePages } from '../../../src/lib/site-pages.js';
import { SITE_BAR } from '../../../src/lib/html.js';
import yaml from 'js-yaml';

/** Each built explorer's settings, as the explorer's settings give them. */
const settings = new Map();

/** A built explorer with its settings as given, in YAML. */
function site(config) {
  const dir = mkdtempSync(join(tmpdir(), 'explorer-site-pages-'));
  settings.set(dir, yaml.load(config));
  return dir;
}

describe('buildSitePages', () => {
  it('stops when the menu names a page the folder has no page for, or two, or names one with no folder', () => {
    const dir = site('name: Test\npages: pages\nmenu:\n  - autogenerate: domains\n  - label: Help\n    items: [help/sign-in]\n');
    try {
      mkdirSync(join(dir, 'pages', 'help'), { recursive: true });
      writeFileSync(join(dir, 'pages', 'help', 'limits.md'), '# Limits\n');
      assert.throws(() => buildSitePages(dir, settings.get(dir)), /menu names page help\/sign-in, but pages has no help\/sign-in\.md or help\/sign-in\.html\. Its pages: help\/limits\./);
      assert.throws(() => buildSitePages(dir, { ...settings.get(dir), pages: undefined }), /menu names page help\/sign-in, but its settings name no pages folder/);
      writeFileSync(join(dir, 'pages', 'help', 'sign-in.html'), '<h1>Sign in</h1>');
      buildSitePages(dir, settings.get(dir));
      writeFileSync(join(dir, 'pages', 'help', 'sign-in.md'), '# Sign in\n');
      assert.throws(() => buildSitePages(dir, settings.get(dir)), /both help\/sign-in\.md and help\/sign-in\.html/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('renders each Markdown page as an HTML page beside it, titled by its first heading', () => {
    const dir = site('name: AI Services\npages: pages\n');
    try {
      mkdirSync(join(dir, 'pages', 'guides'), { recursive: true });
      writeFileSync(join(dir, 'pages', 'getting-started.md'), '# Getting started\n\nCall [the API](../api-reference/x.html).\n\n```bash\ncurl x\n```\n');
      writeFileSync(join(dir, 'pages', 'guides', 'audio.md'), 'No heading here.\n');
      buildSitePages(dir, settings.get(dir));
      const page = readFileSync(join(dir, 'pages', 'getting-started.html'), 'utf8');
      assert.match(page, /<title>AI Services — Getting started<\/title>/);
      assert.match(page, /<a href="\.\.\/api-reference\/x\.html">the API<\/a>/);
      assert.match(page, /<pre><code class="language-bash">curl x/);
      assert.ok(page.includes(SITE_BAR), 'it has the bar across the top, whose name leads home');
      const nested = readFileSync(join(dir, 'pages', 'guides', 'audio.html'), 'utf8');
      assert.match(nested, /<title>AI Services — Audio<\/title>/, 'titled by its file name without a heading');
      assert.ok(nested.includes(SITE_BAR));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves an HTML page as it is, beside the Markdown ones', () => {
    const dir = site('name: Safety Net Blueprint\npages: authored\n');
    try {
      mkdirSync(join(dir, 'authored'), { recursive: true });
      const page = '<!DOCTYPE html><html><head><title>Executive Summary</title></head><body><a href="adoption-model.html">Adoption Model</a></body></html>';
      writeFileSync(join(dir, 'authored', 'executive-summary.html'), page);
      buildSitePages(dir, settings.get(dir));
      assert.equal(readFileSync(join(dir, 'authored', 'executive-summary.html'), 'utf8'), page);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does nothing when the settings name no pages', () => {
    const dir = site('name: AI Services\n');
    try {
      buildSitePages(dir, settings.get(dir));
      assert.ok(!existsSync(join(dir, 'pages')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails, naming the folder, when it is not there', () => {
    const dir = site('name: AI Services\npages: pages\n');
    try {
      assert.throws(() => buildSitePages(dir, settings.get(dir)), /name pages: pages, but .*pages doesn't exist/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
