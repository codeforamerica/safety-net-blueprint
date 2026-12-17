/**
 * A context's overview: what it is, its APIs' descriptions and the
 * scenarios that show them working, the domains it exchanges calls and
 * events with, and the files it's made from. It's the first of the context's tabs (lib/context-tabs.js),
 * beside its reference, state machines, events, rules and data dictionary,
 * which its side menu lists too, above the other contexts. A set's only
 * context's overview is the site's home page, with its header and footer.
 *
 * A context is a domain, the `x-domain` its documents declare, however the
 * set is split into packages.
 */

import { COLORS } from '../lib/theme.js';
import { esc } from '../lib/html.js';
import { twoColumnPage } from '../lib/layout.js';
import { CONTEXT_LINKS } from '../lib/context-tabs.js';
import { neighborsSvg, FLOW_COLOR } from './render.js';
import { contextAbout } from './context-about.js';
import { siteHeader, siteFooter } from '../lib/site-header.js';

/**
 * Each domain's overview, by the snake_case id the context map uses.
 *
 * @param {object} opts
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} opts.config - The site's settings
 * @param {object} opts.mapConfig - The context map's domains, events and calls (resolveConfig())
 * @returns {Map<string, string>} HTML, by domain id
 */
export function contextPages({ docs, config, mapConfig }) {
  const domains = mapConfig.domains ?? [];
  return new Map(domains.map((entry) => [entry.id, page({
    entry,
    ...contextAbout({ docs, config, domain: entry.id.replace(/_/g, '-') }),
    config,
    neighbors: neighborsSvg(mapConfig, entry.id),
    others: domains.filter((d) => d.id !== entry.id),
  })]));
}

const STYLE = `
  .ctx-panel p { font-size:14px; line-height:1.6; }
  .ctx-panel { background:${COLORS.white}; border:1px solid ${COLORS.sandDark}; border-radius:8px; padding:16px 20px; margin-bottom:16px; }
  .ctx-panel h2 { font-size:15px; margin:0 0 12px; }
  .ctx-legend { display:flex; gap:16px; justify-content:flex-end; font-size:12px; color:${COLORS.textLight}; margin-bottom:8px; }
  .ctx-none { font-size:13px; color:${COLORS.textLight}; }
`;

function page({ entry, about, sources, neighbors, others, config }) {
  const label = entry.label;
  const navHtml = `
    ${CONTEXT_LINKS}
    ${others.length ? `<div class="nav-section">
      <div class="nav-section-label">Other contexts</div>
      ${others.map((d) => `<a class="nav-link" href="domain_${d.id}.html">${esc(d.label)}</a>`).join('\n      ')}
    </div>` : ''}`;

  const mainHtml = `
    ${about ? `<section id="about" class="ctx-panel">${about}</section>` : ''}
    ${others.length ? `<section id="relationships" class="ctx-panel">
      <h2>Relationships</h2>
      ${neighbors
        ? `<div class="ctx-legend"><span style="color:${FLOW_COLOR.event}">⚡ Event</span><span style="color:${FLOW_COLOR.api}"><i>⇄ API call</i></span></div>${neighbors}`
        : `<p class="ctx-none">${esc(label)} exchanges no calls or events with another context.</p>`}
    </section>` : ''}
    ${sources ? `<section id="sources" class="ctx-panel"><h2>Made from</h2>${sources}</section>` : ''}
    ${others.length ? '' : siteFooter(config)}`;

  return twoColumnPage({
    title: `${esc(config.name)} — ${esc(label)}`,
    breadcrumbs: [],
    // The only context's overview is the home page (hub.js), with the site's header and footer.
    headerHtml: others.length ? '' : siteHeader(config, '../'),
    navHtml,
    mainHtml,
    navWidth: 200,
    extraStyle: STYLE,
  });
}
