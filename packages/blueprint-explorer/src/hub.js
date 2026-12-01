#!/usr/bin/env node
/**
 * build-hub.js
 *
 * Generates <contentDir>/index.html.
 * Output tags on each card are discovered by scanning the tool/diagram output
 * directories — nothing is hard-coded.
 *
 * Usage:
 *   node build-hub.js [--content=<path>]
 *
 *   --content  Path to the content package (e.g. packages/safety-net-explorer).
 *              Contains config.yaml, diagrams/, and receives index.html output.
 *              Defaults to ../safety-net-explorer.
 */

import { readdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './lib/config.js';
import { esc } from './lib/html.js';
import { build as buildAuthored } from './authored.js';
import { addControlPanel } from './lib/control-panel.js';
import { addSiteScript } from './lib/site-script.js';
import { addSiteRouting } from './lib/site-routing.js';
import { buildSitePages } from './lib/site-pages.js';
import { inlineMd } from './lib/markdown.js';
import { scriptFlags } from './lib/flags.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, authoredDir?: string }} opts
 */
export function build({ contentDir, authoredDir }) {
// ── Authored pages ────────────────────────────────────────────────────────────

buildAuthored({ contentDir, authoredDir });
// The site's own pages, before the control panel and its script go on every page.
buildSitePages(contentDir);

// ── Load content config ───────────────────────────────────────────────────────

const hubConfig     = loadConfig(contentDir);
const projectName   = hubConfig.name;
const repoUrl       = hubConfig.repo?.url;
const featuredLinks = hubConfig.featured_links ?? [];
// The site's title on its home page.
const siteTitle     = hubConfig.title ?? `${projectName} Explorer`;
// What the site is, under its title; a sentence or two of Markdown.
const tagline       = hubConfig.tagline ?? `Reference and tools for the ${projectName} contracts.`;
// Who publishes it, in the footer.
const organization  = hubConfig.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };
// The site's own mark in the header, in place of the Blueprint's.
const logo          = hubConfig.logo ?? null;

// ── Directory scanning ────────────────────────────────────────────────────────

/**
 * Scan a directory for non-index HTML files and return sorted page entries.
 * @param {string} dir  Absolute path to scan.
 * @param {(slug: string) => string} labelFn  Slug → display label.
 */
function scanPages(dir, labelFn = defaultLabel) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith('.html') && f !== 'index.html')
    // An adapter's page, which Try it lists rather than the API reference.
    .filter(f => !readFileSync(join(dir, f), 'utf8').includes('<meta name="blueprint-adapter"'))
    .map(f => ({ slug: f.replace('.html', ''), label: labelFn(f.replace('.html', '')) }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

function defaultLabel(slug) {
  return slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * A card heading, linked only where the page it points at was written.
 *
 * A tool with nothing to document writes nothing: a contract set declaring no
 * rule graphs produces no rules-docs, and the card linking into that section
 * was a 404 on the front page of the site. The card stays — the capability is
 * real and worth knowing about — but it stops pretending to lead somewhere.
 */
function sectionTitle(contentDir, label, href) {
  const target = join(contentDir, href.split('#')[0]);
  return existsSync(target)
    ? `<h4><a href="${href}" class="card-link">${label}</a></h4>`
    : `<h4><span class="card-link card-link--absent"`
      + ` title="Not generated for this contract set">${label}</span></h4>`;
}

// ── Output tag HTML ───────────────────────────────────────────────────────────

/** How many of a card's pages it lists before linking to all of them. */
const SHOWN = 4;

function tag(href, label, dotClass) {
  return `            <a href="${href}" class="output-tag">
              <span class="dot ${dotClass}"></span>${label}
            </a>`;
}

/**
 * A card's links: the first few of its pages, then one to all of them when
 * there are more, so a card stays the same size as a contract set grows.
 *
 * @param {{ href: string, label: string }[]} links
 * @param {string} dotClass
 * @param {{ href: string, noun: string }} all - The section's own index
 * @param {string[]} [extra] - Tags that always follow
 */
function tagList(links, dotClass, all, extra = []) {
  if (!links.length && !extra.length) return '';
  const tags = links.slice(0, SHOWN).map(({ href, label }) => tag(href, label, dotClass));
  if (links.length > SHOWN) tags.push(tag(all.href, `All ${links.length} ${all.noun}`, 'dot-grey'));
  return `
          <div class="card-outputs">
${[...tags, ...extra].join('\n')}
          </div>`;
}

function outputTags(pages, basePath, dotClass, all) {
  return tagList(pages.map(({ slug, label }) => ({ href: `${basePath}/${slug}.html`, label })), dotClass, all);
}

// Context map pages have a `domain_` prefix — strip it for the label
function contextMapLabel(slug) {
  return slug.replace(/^domain_/, '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Rules-docs slugs are `{domain}-{rulesetName}` — strip the domain prefix for the chip label
function rulesLabel(slug) {
  const rulesetName = slug.replace(/^[^-]+-/, '');
  return rulesetName.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}

// An annotation registry's page is titled with its name as the contracts
// write it, `probeQuestions`; its slug is lowercased, `probequestions`.
function titleLabel(dir) {
  return (slug) => {
    const title = readFileSync(join(dir, `${slug}.html`), 'utf8').match(/<title>([^<]*?)\s+—/)?.[1];
    return title ? defaultLabel(title.replace(/([a-z])([A-Z])/g, '$1 $2')) : defaultLabel(slug);
  };
}

// ── Discover pages ────────────────────────────────────────────────────────────

const apiPages     = scanPages(join(contentDir, 'api-reference'));
const dictPages    = scanPages(join(contentDir, 'data-dictionaries'));
const smPages      = scanPages(join(contentDir, 'state-machine-docs'));
const rulesPages   = scanPages(join(contentDir, 'rules-docs'), rulesLabel);
const eventPages   = scanPages(join(contentDir, 'event-catalog'));
const annotationPages = scanPages(join(contentDir, 'annotations-explorer'), titleLabel(join(contentDir, 'annotations-explorer')));
const contextPages = scanPages(join(contentDir, 'context-map'), contextMapLabel)
  .filter(p => p.slug.startsWith('domain_'));

// The scenarios the Scenarios page offers, the one it opens with first, each
// opened with #tour=<path>.
const toursFile = join(contentDir, 'scenarios', 'tours.json');
const tours = existsSync(toursFile) ? JSON.parse(readFileSync(toursFile, 'utf8')) : null;
const scenarioTags = tours ? tagList(
  [...tours].sort((x, y) => (y.path === hubConfig.first_tour) - (x.path === hubConfig.first_tour))
    .map(({ path, title }) => ({ href: `scenarios/index.html#tour=${encodeURIComponent(path)}`, label: esc(title) })),
  'dot-blue',
  { href: 'scenarios/index.html', noun: 'scenarios' },
) : '';

// The playground's moments, from config.yaml (playground/build.js).
const conversation = hubConfig.playground?.moments?.conversation;
const playgroundPage = existsSync(join(contentDir, 'playground', 'conversation.html')) ? 'playground/conversation.html' : null;

// ── Featured links HTML ───────────────────────────────────────────────────────

const featuredLinksHtml = featuredLinks.length ? `
    <div style="margin-top:1.5rem;display:flex;justify-content:center;align-items:center;gap:0.5rem;flex-wrap:wrap;">
      ${hubConfig.featured_heading ? `<span style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.5);letter-spacing:0.04em;text-transform:uppercase;">${esc(hubConfig.featured_heading)}</span>` : ''}
      ${featuredLinks.map(l => `<a href="${l.href}" style="font-size:12.5px;font-weight:600;color:white;text-decoration:none;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.25);padding:0.3rem 0.875rem;border-radius:100px;">${l.label}</a>`).join('\n      ')}
    </div>` : '';

// ── HTML ──────────────────────────────────────────────────────────────────────

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(siteTitle)}</title>
  <style>
    :root {
      --dark-blue:    #2B1A78;
      --mid-blue:     #5650BE;
      --light-blue:   #C2C0E8;
      --pale-blue:    #E6EBF9;
      --deep-green:   #006152;
      --mid-green:    #00AD93;
      --light-green:  #E2F9F6;
      --sand-dark:    #E9CCBE;
      --sand-mid:     #F7EDE8;
      --warm-yellow:  #FFB446;
      --text:         #1a1a1a;
      --text-mid:     #444;
      --text-light:   #666;
      --bg:           #F3F3F3;
      --white:        #FFFFFF;
    }

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
    }

    /* ── Header ──────────────────────────────────────────────────── */

    header {
      background: var(--dark-blue);
      color: var(--white);
      padding: 0 2rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 52px;
      border-bottom: 3px solid var(--mid-blue);
    }

    .wordmark {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .wordmark svg, .wordmark img { width: auto; height: 22px; flex-shrink: 0; }

    header h1 {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }

    header nav a {
      color: var(--light-blue);
      font-size: 12px;
      text-decoration: none;
      padding: 0.25rem 0.5rem;
      border-radius: 4px;
    }

    header nav a:hover { color: var(--white); background: rgba(255,255,255,0.1); }

    /* ── Hero ────────────────────────────────────────────────────── */

    .hero {
      background: linear-gradient(135deg, var(--dark-blue) 0%, #3d2a9a 60%, var(--mid-blue) 100%);
      color: var(--white);
      padding: 4rem 2rem 3.5rem;
      text-align: center;
      position: relative;
      overflow: hidden;
    }

    .hero::before {
      content: '';
      position: absolute;
      inset: 0;
      background-image:
        radial-gradient(circle at 20% 50%, rgba(194,192,232,0.12) 0%, transparent 50%),
        radial-gradient(circle at 80% 20%, rgba(0,173,147,0.08) 0%, transparent 40%);
      pointer-events: none;
    }

    .hero h2 {
      font-size: 2.25rem;
      font-weight: 800;
      line-height: 1.15;
      margin-bottom: 0.75rem;
      letter-spacing: -0.02em;
    }

    .hero p {
      font-size: 1rem;
      color: rgba(255,255,255,0.75);
      max-width: 520px;
      margin: 0 auto;
      line-height: 1.6;
    }

    /* ── Main layout ─────────────────────────────────────────────── */

    main {
      max-width: 1080px;
      margin: 0 auto;
      padding: 3rem 2rem 4rem;
    }

    /* ── Card grid ───────────────────────────────────────────────── */

    .card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 1rem;
    }

    .card {
      background: var(--white);
      border: 1px solid var(--sand-dark);
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      position: relative;
      transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
    }

    .card:hover {
      border-color: var(--mid-blue);
      box-shadow: 0 4px 16px rgba(43,26,120,0.1);
      transform: translateY(-1px);
    }

    .card-title { color: inherit; font: inherit; }

    .card-link {
      text-decoration: none;
      color: inherit;
    }

    .card-link::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 0;
    }

    /* A section this contract set produced nothing for. The card still
       describes the capability; it just does not lead anywhere. */
    .card-link--absent { color: var(--text-light); cursor: default; }
    .card-link--absent::after { content: none; }

    .card-accent { height: 4px; }

    .accent-blue   { background: linear-gradient(90deg, var(--dark-blue), var(--mid-blue)); }
    .accent-green  { background: linear-gradient(90deg, var(--deep-green), var(--mid-green)); }
    .accent-yellow { background: linear-gradient(90deg, #c98a00, var(--warm-yellow)); }
    .accent-sand   { background: linear-gradient(90deg, #b5917a, var(--sand-dark)); }

    .card-body {
      padding: 1.25rem 1.375rem 1.375rem;
      display: flex;
      flex-direction: column;
      flex: 1;
    }

    .card-icon {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 0.875rem;
      flex-shrink: 0;
    }

    .icon-blue   { background: var(--pale-blue); }
    .icon-green  { background: var(--light-green); }
    .icon-yellow { background: #FFF3E0; }
    .icon-sand   { background: var(--sand-mid); }

    .card-icon svg { width: 20px; height: 20px; display: block; }

    .card-header-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 0.375rem;
    }

    .card h4 {
      font-size: 0.9375rem;
      font-weight: 700;
      color: var(--dark-blue);
      line-height: 1.3;
    }

    .card p {
      font-size: 0.8125rem;
      color: var(--text-light);
      line-height: 1.55;
      flex: 1;
    }

    /* ── Output tags ─────────────────────────────────────────────── */

    .card-outputs {
      margin-top: 1rem;
      padding-top: 0.875rem;
      border-top: 1px solid var(--sand-dark);
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
      position: relative;
      z-index: 1;
    }

    .output-tag {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--text-mid);
      background: var(--bg);
      border: 1px solid var(--sand-dark);
      border-radius: 4px;
      padding: 0.2rem 0.5rem;
      text-decoration: none;
      position: relative;
      z-index: 1;
      transition: border-color 0.15s, color 0.15s;
    }

    .output-tag:hover { border-color: var(--mid-blue); color: var(--mid-blue); }

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .dot-blue   { background: var(--mid-blue); }
    .dot-green  { background: var(--mid-green); }
    .dot-yellow { background: var(--warm-yellow); }
    .dot-grey   { background: #aaa; }

    /* ── Footer ──────────────────────────────────────────────────── */

    footer {
      border-top: 1px solid var(--sand-dark);
      background: var(--white);
      padding: 1.5rem 2rem;
      text-align: center;
      font-size: 12px;
      color: var(--text-light);
    }

    footer a { color: var(--mid-blue); text-decoration: none; }
    footer a:hover { text-decoration: underline; }

    @media (max-width: 600px) {
      .hero h2 { font-size: 1.625rem; }
      main { padding: 2rem 1rem 3rem; }
    }
  </style>
</head>
<body>

  <header>
    <div class="wordmark">
      ${logo ? `<img src="${esc(logo)}" alt="">` : `<svg viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <polygon points="11,1 20,6 20,16 11,21 2,16 2,6" fill="none" stroke="#C2C0E8" stroke-width="1.5"/>
        <polygon points="11,5 17,8.5 17,13.5 11,17 5,13.5 5,8.5" fill="#5650BE"/>
      </svg>`}
      <h1>${projectName}</h1>
    </div>
    <nav>
      ${repoUrl ? `<a href="${repoUrl}">GitHub</a>` : ''}
    </nav>
  </header>

  <div class="hero">
    <h2>${esc(siteTitle)}</h2>
    <p>${inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:inherit;text-decoration:underline;">$1</a>')}</p>${featuredLinksHtml}
  </div>

  <main>

    <div class="card-grid">

      ${playgroundPage ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="2" y="11" width="7" height="7" rx="1" fill="#5650BE"/>
              <circle cx="14.5" cy="14.5" r="3.5" fill="#5650BE"/>
              <path d="M10 2 L14.2 9.5 H5.8 Z" fill="#5650BE"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Playground", playgroundPage)}
          </div>
          <p>Try what the contracts can do, as it's used in a moment of a service, live in your browser.</p>${tagList([{ href: playgroundPage, label: esc(conversation?.title ?? 'A conversation') }], 'dot-blue')}
        </div>
      </div>` : ''}

      ${tours?.length ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle cx="10" cy="10" r="8" fill="#5650BE"/>
              <path d="M8 6.5 L14 10 L8 13.5 Z" fill="white"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Scenarios", "scenarios/index.html")}
          </div>
          <p>Play the scenarios a step at a time. Each step runs live against the mock server in your browser, built from the contracts.</p>${scenarioTags}
        </div>
      </div>` : ''}

      ${apiPages.length ? `<div class="card">
        <div class="card-accent accent-green"></div>
        <div class="card-body">
          <div class="card-icon icon-green">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="3" y="3" width="14" height="3" rx="1.5" fill="#006152"/>
              <rect x="3" y="8.5" width="9" height="2" rx="1" fill="#00AD93"/>
              <rect x="3" y="12" width="11" height="2" rx="1" fill="#00AD93"/>
              <rect x="3" y="15.5" width="7" height="2" rx="1" fill="#00AD93"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "API Reference", "api-reference/index.html")}
          </div>
          <p>Static reference for all contract APIs — endpoints, parameters, request and response schemas. No running mock server required.</p>${outputTags(apiPages, `api-reference`, 'dot-green', { href: 'api-reference/index.html', noun: 'APIs' })}
        </div>
      </div>` : ''}

      ${dictPages.length ? `<div class="card">
        <div class="card-accent accent-green"></div>
        <div class="card-body">
          <div class="card-icon icon-green">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="1" y="1" width="18" height="18" rx="2.5" fill="#006152"/>
              <rect x="1" y="1" width="18" height="5.5" rx="2.5" fill="#00AD93"/>
              <rect x="1" y="6.5" width="5.5" height="12.5" fill="#00AD93"/>
              <rect x="1" y="6.5" width="5.5" height="5.5" fill="#33c4ad"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Data Dictionary", "data-dictionaries/index.html")}
          </div>
          <p>Field-level reference for the data model — types, enums, relationships, and annotations from the OpenAPI specs.</p>${outputTags(dictPages, `data-dictionaries`, 'dot-green', { href: 'data-dictionaries/index.html', noun: 'data dictionaries' })}
        </div>
      </div>` : ''}

      ${smPages.length ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle cx="4" cy="10" r="3" fill="#2B1A78"/>
              <circle cx="16" cy="4.5" r="3" fill="#5650BE"/>
              <circle cx="16" cy="15.5" r="3" fill="#5650BE"/>
              <line x1="7" y1="9" x2="13" y2="5.5" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="7" y1="11" x2="13" y2="14.5" stroke="#5650BE" stroke-width="1.5"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "State Machine Docs", "state-machine-docs/index.html")}
          </div>
          <p>Generated reference for the state machines defined in the contracts — states, transitions, actions, and event subscriptions.</p>${outputTags(smPages, `state-machine-docs`, 'dot-blue', { href: 'state-machine-docs/index.html', noun: 'state machines' })}
        </div>
      </div>` : ''}

      ${rulesPages.length ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle cx="4"  cy="4"  r="2.5" fill="#2B1A78"/>
              <circle cx="16" cy="4"  r="2.5" fill="#5650BE"/>
              <circle cx="4"  cy="16" r="2.5" fill="#5650BE"/>
              <circle cx="16" cy="16" r="2.5" fill="#5650BE"/>
              <circle cx="10" cy="10" r="2.5" fill="#2B1A78"/>
              <line x1="6" y1="5"  x2="8.5"  y2="8.5"  stroke="#5650BE" stroke-width="1.5"/>
              <line x1="14" y1="5"  x2="11.5" y2="8.5"  stroke="#5650BE" stroke-width="1.5"/>
              <line x1="6"  y1="15" x2="8.5"  y2="11.5" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="14" y1="15" x2="11.5" y2="11.5" stroke="#5650BE" stroke-width="1.5"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Rules Docs", "rules-docs/index.html")}
          </div>
          <p>Dependency graph visualizer for blueprint rulesets — inputs, intermediate facts, outputs, policy citations, and browser-side evaluation.</p>${outputTags(rulesPages, `rules-docs`, 'dot-blue', { href: 'rules-docs/index.html', noun: 'rulesets' })}
        </div>
      </div>` : ''}

      ${eventPages.length ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle cx="10" cy="10" r="4" fill="#5650BE"/>
              <circle cx="10" cy="10" r="1.5" fill="white"/>
              <circle cx="3.5" cy="5" r="2" fill="#2B1A78"/>
              <circle cx="16.5" cy="5" r="2" fill="#2B1A78"/>
              <circle cx="3.5" cy="15" r="2" fill="#2B1A78"/>
              <circle cx="16.5" cy="15" r="2" fill="#2B1A78"/>
              <line x1="6" y1="6.5" x2="8" y2="8.5" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="14" y1="6.5" x2="12" y2="8.5" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="6" y1="13.5" x2="8" y2="11.5" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="14" y1="13.5" x2="12" y2="11.5" stroke="#5650BE" stroke-width="1.5"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Event Catalog", "event-catalog/index.html")}
          </div>
          <p>Cross-domain event reference — every published event with its emitting domain and all subscribers, derived from state machine contracts.</p>${outputTags(eventPages, `event-catalog`, 'dot-blue', { href: 'event-catalog/index.html', noun: 'domains' })}
        </div>
      </div>` : ''}

      ${annotationPages.length ? `<div class="card">
        <div class="card-accent accent-sand"></div>
        <div class="card-body">
          <div class="card-icon icon-sand">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="2" y="3" width="16" height="2.5" rx="1.25" fill="#b5917a"/>
              <rect x="2" y="7.5" width="10" height="2" rx="1" fill="#e9ccbe"/>
              <rect x="2" y="11.5" width="12" height="2" rx="1" fill="#e9ccbe"/>
              <rect x="2" y="15.5" width="7" height="2" rx="1" fill="#e9ccbe"/>
              <circle cx="16" cy="14" r="3.5" fill="#f7ede8" stroke="#b5917a" stroke-width="1.5"/>
              <line x1="14.5" y1="14" x2="17.5" y2="14" stroke="#b5917a" stroke-width="1.5" stroke-linecap="round"/>
              <line x1="16" y1="12.5" x2="16" y2="15.5" stroke="#b5917a" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Annotation Registry", "annotations-explorer/index.html")}
          </div>
          <p>Registry coverage explorer — every annotation registry entry with the schema fields, operations, events, and facts that reference it.</p>${outputTags(annotationPages, `annotations-explorer`, 'dot-yellow', { href: 'annotations-explorer/index.html', noun: 'registries' })}
        </div>
      </div>` : ''}


      ${contextPages.length ? `<div class="card">
        <div class="card-accent accent-blue"></div>
        <div class="card-body">
          <div class="card-icon icon-blue">
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <circle cx="10" cy="10" r="3.5" fill="#5650BE"/>
              <circle cx="3" cy="4" r="2.5" fill="#2B1A78"/>
              <circle cx="17" cy="4" r="2.5" fill="#2B1A78"/>
              <circle cx="3" cy="16" r="2.5" fill="#2B1A78"/>
              <circle cx="17" cy="16" r="2.5" fill="#2B1A78"/>
              <line x1="5" y1="5.5" x2="7.5" y2="8" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="15" y1="5.5" x2="12.5" y2="8" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="5" y1="14.5" x2="7.5" y2="12" stroke="#5650BE" stroke-width="1.5"/>
              <line x1="15" y1="14.5" x2="12.5" y2="12" stroke="#5650BE" stroke-width="1.5"/>
            </svg>
          </div>
          <div class="card-header-row">
            ${sectionTitle(contentDir, "Context Map", "context-map/domains.html")}
          </div>
          <p>Visual map of the bounded contexts, systems, and integration relationships across the domains.</p>${outputTags(contextPages, `context-map`, 'dot-blue', { href: 'context-map/domains.html', noun: 'domains' })}
        </div>
      </div>` : ''}

    </div>

  </main>

  <footer>
    ${repoUrl ? `<a href="${repoUrl}">${projectName}</a>` : projectName}
    &nbsp;·&nbsp;
    ${organization.url ? `<a href="${esc(organization.url)}">${esc(organization.name)}</a>` : esc(organization.name)}
  </footer>

</body>
</html>`;

writeFileSync(join(contentDir, 'index.html'), html, 'utf8');
console.log(`  wrote ${join(contentDir, 'index.html')}`);

// Built last, the hub puts the control panel's button on every page, its own
// too, and the site's own script, if config.yaml names one.
addControlPanel(contentDir);
addSiteScript(contentDir);
addSiteRouting(contentDir);
} // end build()

// CLI entry point
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flags = scriptFlags('Usage: node hub.js --content=<path> [--authored=<source-dir>]', {
    options: { authored: { type: 'string' } },
    required: ['content'],
  });
  build({
    contentDir: flags.content,
    authoredDir: flags.authored ? resolve(process.cwd(), flags.authored) : undefined,
  });
}
