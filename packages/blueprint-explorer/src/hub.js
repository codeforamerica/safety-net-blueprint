/**
 * The site's home page, <contentDir>/index.html: a card for each of the
 * set's domains, with what it is, each opening its overview, under the
 * site's title and tagline.
 *
 * Built last, after every section, it also builds the site's own pages, and
 * puts the control panel, the site's script and what removes
 * the portal's links without environments on every page.
 */

import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { esc } from './lib/html.js';
import { cardsHeading, cardsHtml, CARDS_STYLE } from './lib/cards.js';
import { addColors } from './lib/site-colors.js';
import { twoColumnPage } from './lib/layout.js';
import { addControlPanel } from './lib/control-panel.js';
import { addSiteScript } from './lib/site-script.js';
import { addEnvironmentsHook } from './lib/environment-script.js';
import { buildSitePages } from './lib/site-pages.js';
import { featuredCards, siteTitle, siteHeader, siteFooter } from './lib/site-header.js';
import { resolveConfig, PLATFORM } from './context-map/resolve-config.js';

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
  // The site's own pages, before the control panel and its script go on every page.
  buildSitePages(contentDir, config);

  // The contexts with a page, which the site doesn't have when it hides the
  // context map: the set's own, then the platform, the framework's, as the menu lists them.
  const mapConfig = resolveConfig(docs, config);
  const withPage = mapConfig.domains.filter((d) => existsSync(join(contentDir, 'context-map', `domain_${d.id}.html`)));
  const contexts = [...withPage.filter((d) => d.id !== PLATFORM), ...withPage.filter((d) => d.id === PLATFORM)];

  // The site's menu lists the domains too (site-menu.js), so the page has no menu of its own.
  // The links the site features first, then the domains, headed apart when there are both.
  const featured = featuredCards(config);
  const domains = cardsHtml(contexts.map((d) => ({ label: d.label, href: `context-map/domain_${d.id}.html`, about: d.description })));
  const mainHtml = `${featured}${featured && domains ? cardsHeading('Domains') : ''}${domains}${siteFooter(config)}`;

  writeFileSync(join(contentDir, 'index.html'), twoColumnPage({
    title: esc(siteTitle(config)),
    breadcrumbs: [],
    headerHtml: siteHeader(config),
    navHtml: '',
    mainHtml,
    navWidth: 220,
    extraStyle: CARDS_STYLE,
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
