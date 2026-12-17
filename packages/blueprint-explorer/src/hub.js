/**
 * The site's home page, <contentDir>/index.html: the map of its contexts,
 * each opening its context's page, with a menu of them on the left, under
 * the site's title and tagline.
 *
 * Built last, after every section, it also builds the authored pages and the
 * site's own, and puts the control panel, the site's script and what removes
 * the portal's links without environments on every page.
 */

import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { esc } from './lib/html.js';
import { COLORS } from './lib/theme.js';
import { twoColumnPage } from './lib/layout.js';
import { build as buildAuthored } from './authored.js';
import { addControlPanel } from './lib/control-panel.js';
import { addSiteScript } from './lib/site-script.js';
import { addEnvironmentsHook } from './lib/environment-script.js';
import { buildSitePages } from './lib/site-pages.js';
import { inlineMd } from './lib/markdown.js';
import { resolveConfig } from './context-map/resolve-config.js';
import { overviewSvg } from './context-map/render.js';

/**
 * @param {{ contentDir: string, authoredDir?: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, authoredDir, docs, config }) {
  buildAuthored({ contentDir, authoredDir, config });
  // The site's own pages, before the control panel and its script go on every page.
  buildSitePages(contentDir, config);

  const projectName = config.name;
  // The site's title on its home page.
  const siteTitle = config.title ?? `${projectName} Explorer`;
  // What the site is, under its title; a sentence or two of Markdown.
  const tagline = config.tagline ?? `Reference and tools for the ${projectName} contracts.`;
  // Who publishes it, at the foot of the page.
  const organization = config.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };

  // The contexts with a page, which the site doesn't have when it hides the context map.
  const mapConfig = resolveConfig(docs, config);
  const contexts = mapConfig.domains.filter((d) => existsSync(join(contentDir, 'context-map', `domain_${d.id}.html`)));

  const links = (config.featured_links ?? []).map((l) => `<a href="${esc(l.href)}" style="color:${COLORS.white};text-decoration:none;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.25);padding:0.15rem 0.7rem;border-radius:100px;font-size:12px;font-weight:600;">${esc(l.label)}</a>`);
  const headerHtml = `<div style="background:${COLORS.darkBlue};color:${COLORS.white};padding:0.75rem 1.25rem 0.9rem;display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
    <span style="font-size:1.1rem;font-weight:800;">${esc(siteTitle)}</span>
    <span style="font-size:13px;color:rgba(255,255,255,0.75);">${inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:inherit;text-decoration:underline;">$1</a>')}</span>
    ${links.length ? `<span style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-left:auto;">${config.featured_heading ? `<span style="font-size:11px;color:rgba(255,255,255,0.5);text-transform:uppercase;letter-spacing:0.04em;align-self:center;">${esc(config.featured_heading)}</span>` : ''}${links.join('')}</span>` : ''}
  </div>`;

  const navHtml = contexts.length ? `<div class="nav-section"><div class="nav-section-label">Contexts</div>
      ${contexts.map((d) => `<a class="nav-link" href="context-map/domain_${d.id}.html">${esc(d.label)}</a>`).join('\n      ')}</div>` : '';

  const footer = `<p style="margin-top:2rem;font-size:12px;color:${COLORS.textLight};">${config.repo?.url ? `<a href="${esc(config.repo.url)}" style="color:${COLORS.midBlue};">${esc(projectName)}</a>` : esc(projectName)} · ${organization.url ? `<a href="${esc(organization.url)}" style="color:${COLORS.midBlue};">${esc(organization.name)}</a>` : esc(organization.name)}</p>`;
  const mainHtml = `${contexts.length ? `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;padding:12px;">${overviewSvg({ ...mapConfig, domains: contexts }, 'context-map/')}</div>` : ''}${footer}`;

  writeFileSync(join(contentDir, 'index.html'), twoColumnPage({
    title: esc(siteTitle),
    breadcrumbs: [],
    headerHtml,
    navHtml,
    mainHtml,
    navWidth: 220,
  }), 'utf8');
  console.error(`  wrote ${join(contentDir, 'index.html')}`);

  // Built last, the hub puts the control panel's button on every page, its own
  // too, once a portal has added the mock, the site's own script, if the
  // settings name one, and what removes the portal's links without environments.
  addControlPanel(contentDir);
  addSiteScript(contentDir, config);
  addEnvironmentsHook(contentDir);
}
