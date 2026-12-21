/**
 * The site's home page, <contentDir>/index.html: the map of its contexts,
 * each opening its context's page, with a menu of them on the left, under
 * the site's title and tagline. A site with one context opens on that
 * context's overview instead.
 *
 * Built last, after every section, it also builds the authored pages and the
 * site's own, and puts the control panel, the site's script and what removes
 * the portal's links without environments on every page.
 */

import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { esc } from './lib/html.js';
import { COLORS } from './lib/theme.js';
import { addColors } from './lib/site-colors.js';
import { twoColumnPage } from './lib/layout.js';
import { build as buildAuthored } from './authored.js';
import { addControlPanel } from './lib/control-panel.js';
import { addSiteScript } from './lib/site-script.js';
import { addEnvironmentsHook } from './lib/environment-script.js';
import { buildSitePages } from './lib/site-pages.js';
import { siteTitle, siteHeader, siteFooter } from './lib/site-header.js';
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

  // The contexts with a page, which the site doesn't have when it hides the context map.
  const mapConfig = resolveConfig(docs, config);
  const contexts = mapConfig.domains.filter((d) => existsSync(join(contentDir, 'context-map', `domain_${d.id}.html`)));

  // A site with one context opens on it: a map of one box is a click with nothing to choose.
  if (contexts.length === 1) {
    const overview = `context-map/domain_${contexts[0].id}.html`;
    writeFileSync(join(contentDir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(siteTitle(config))}</title>
<meta http-equiv="refresh" content="0; url=${esc(overview)}"><link rel="canonical" href="${esc(overview)}"></head>
<body><a href="${esc(overview)}">${esc(contexts[0].label)}</a></body></html>
`, 'utf8');
    console.error(`  wrote ${join(contentDir, 'index.html')}, opening ${overview}`);
    finish(contentDir, config);
    return;
  }

  const navHtml = contexts.length ? `<div class="nav-section"><div class="nav-section-label">Contexts</div>
      ${contexts.map((d) => `<a class="nav-link" href="context-map/domain_${d.id}.html">${esc(d.label)}</a>`).join('\n      ')}</div>` : '';

  const mainHtml = `${contexts.length ? `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;padding:12px;">${overviewSvg({ ...mapConfig, domains: contexts }, 'context-map/')}</div>` : ''}${siteFooter(config)}`;

  writeFileSync(join(contentDir, 'index.html'), twoColumnPage({
    title: esc(siteTitle(config)),
    breadcrumbs: [],
    headerHtml: siteHeader(config),
    navHtml,
    mainHtml,
    navWidth: 220,
  }), 'utf8');
  console.error(`  wrote ${join(contentDir, 'index.html')}`);
  finish(contentDir, config);
}

/**
 * Built last, the hub puts the control panel's button on every page, its own
 * too, once a portal has added the mock, the site's own script, if the
 * settings name one, what removes the portal's links without environments,
 * and the site's colors.
 */
function finish(contentDir, config) {
  addColors(contentDir, config.colors);
  addControlPanel(contentDir);
  addSiteScript(contentDir, config);
  addEnvironmentsHook(contentDir);
}
