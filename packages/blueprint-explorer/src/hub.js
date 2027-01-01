/**
 * The site's home page, <contentDir>/index.html: a card for each of the
 * set's domains, with what it is and its ways in, each opening its overview,
 * under the site's title and tagline, then a line for the platform.
 *
 * Built last, after every section, it also builds the site's own pages, and
 * puts the control panel, the site's script and what removes
 * the portal's links without environments on every page.
 */

import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { esc } from './lib/html.js';
import { cardsHtml, CARDS_STYLE } from './lib/cards.js';
import { addColors } from './lib/site-colors.js';
import { twoColumnPage } from './lib/layout.js';
import { addControlPanel } from './lib/control-panel.js';
import { addSiteScript } from './lib/site-script.js';
import { addEnvironmentsHook } from './lib/environment-script.js';
import { buildSitePages } from './lib/site-pages.js';
import { HERO_STYLE, siteTitle, siteHeader, siteFooter } from './lib/site-header.js';
import { domainPages } from './lib/site-menu.js';
import { domainDoc } from './package-docs.js';
import { domainName } from './lib/names.js';
import { COLORS } from './lib/theme.js';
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
  const contexts = withPage.filter((d) => d.id !== PLATFORM);
  const platform = withPage.find((d) => d.id === PLATFORM);
  // What a domain is: its own doc's description, or else its API's.
  const about = (d) => domainDoc(docs, domainName(d.id))?.meta.description ?? d.description;

  // The site's menu lists the domains too (site-menu.js), so the page has no menu of its own.
  // Under the banner, the domains, each with a way into its guides, demos and
  // API reference where it has them; then the platform, which every domain
  // uses, on a line of its own.
  const domains = cardsHtml(contexts.map((d) => ({
    label: d.label, href: `context-map/domain_${d.id}.html`, about: about(d), links: waysIn(contentDir, d),
  })));
  const shared = platform
    ? `<p class="home-shared"><a href="context-map/domain_${platform.id}.html">${esc(platform.label)}</a>${about(platform) ? `, ${esc(lowerFirst(about(platform)))}` : ''}</p>`
    : '';
  const mainHtml = `${siteHeader(config)}${domains}${shared}${siteFooter(config)}`;

  writeFileSync(join(contentDir, 'index.html'), twoColumnPage({
    title: esc(siteTitle(config)),
    breadcrumbs: [],
    headerHtml: '',
    navHtml: '',
    mainHtml,
    navWidth: 220,
    extraStyle: `${CARDS_STYLE}${HERO_STYLE}${HOME_STYLE}`,
  }), 'utf8');
  console.error(`  wrote ${join(contentDir, 'index.html')}`);
  finish(contentDir, config);
}

const HOME_STYLE = `
    .home-shared { font-size: var(--text-sm); color: ${COLORS.textLight}; margin: 0 0 1.5rem; }
    .home-shared a { color: ${COLORS.midBlue}; }`;

const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * A domain's ways in from its card, as its pages in the site's menu name
 * them: its first guide, its playground and its first resource's API
 * reference, those it has.
 */
function waysIn(contentDir, domain) {
  const items = domainPages(contentDir, domain);
  return ['guides', 'playground', 'resources'].flatMap((part) => items.filter((item) => item.part === part)
    .map((item) => ({ label: item.label, href: (item.children?.[0] ?? item).page })));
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
