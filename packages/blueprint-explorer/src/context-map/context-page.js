/**
 * A context's overview: what it is, its APIs' descriptions and the
 * scenarios that show them working, the domains it exchanges calls and
 * events with or shares a kernel with, and how each relates to it, and the
 * files it's made from. It's the first of the context's tabs (lib/context-tabs.js),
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
import { neighborsSvg, FLOW_COLOR, FLOW_MARK } from './render.js';
import { relationshipsOf, dependencies } from './relationships.js';
import { contextAbout } from './context-about.js';
import { siteHeader, siteFooter } from '../lib/site-header.js';

/**
 * Each domain's overview, by the snake_case id the context map uses.
 *
 * @param {object} opts
 * @param {string} [opts.contentDir] - The site, with its data dictionaries built, which overviews link into
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} opts.config - The site's settings
 * @param {object} opts.mapConfig - The context map's domains, events and calls (resolveConfig())
 * @returns {Map<string, string>} HTML, by domain id
 */
export function contextPages({ contentDir, docs, config, mapConfig }) {
  const domains = mapConfig.domains ?? [];
  return new Map(domains.map((entry) => [entry.id, page({
    entry,
    ...contextAbout({ contentDir, docs, config, domain: entry.id.replace(/_/g, '-') }),
    config,
    neighbors: neighborsSvg(mapConfig, entry.id),
    relationships: relationshipList(entry, relationshipsOf(mapConfig, entry.id), domains),
    others: domains.filter((d) => d.id !== entry.id),
  })]));
}

const STYLE = `
  .ctx-panel p { font-size:14px; line-height:1.6; }
  .ctx-panel { background:${COLORS.white}; border:1px solid ${COLORS.sandDark}; border-radius:8px; padding:16px 20px; margin-bottom:16px; }
  .ctx-panel h2 { font-size:15px; margin:0 0 12px; }
  .ctx-legend { display:flex; gap:16px; justify-content:flex-end; font-size:12px; color:${COLORS.textLight}; margin-bottom:8px; }
  .ctx-none { font-size:13px; color:${COLORS.textLight}; }
  .ctx-relationships { font-size:13px; border-collapse:collapse; margin-top:12px; }
  .ctx-relationships th { text-align:left; font-weight:700; color:${COLORS.textLight}; padding:4px 16px 4px 0; }
  .ctx-relationships td { padding:4px 16px 4px 0; border-top:1px solid ${COLORS.sandDark}; }
  .ctx-note { font-size:12px !important; color:${COLORS.textLight}; margin:8px 0 0; }
`;

/**
 * How a context relates to each other one, in Domain-Driven Design's terms
 * (relationships.js): a row for each way one depends on the other, and for
 * each kernel they share, saying how.
 */
function relationshipList(entry, partners, domains) {
  const labelOf = (id) => domains.find((d) => d.id === id)?.label ?? id;
  const me = esc(entry.label);
  // What one depends on the other for, by kind, with the names.
  const how = (items) => [
    ['event', 'listens to'], ['api', 'calls'], ['reference', 'uses'],
  ].flatMap(([type, verb]) => {
    const names = [...new Set(items.filter((item) => item.type === type).map((item) => esc(item.name)))];
    return names.length ? [`${verb} ${names.join(', ')}`] : [];
  }).join('; ');
  const rows = [...partners].flatMap(([id, { kernels, ...flows }]) => {
    const them = esc(labelOf(id));
    const link = `<a href="domain_${id}.html">${them}</a>`;
    const { uses, usedBy } = dependencies(flows);
    return [
      ...(uses.length ? [[link, 'Conformist', `${me} depends on ${them}: ${how(uses)}`]] : []),
      ...(usedBy.length ? [[link, 'Conformist', `${them} depends on ${me}: ${how(usedBy)}`]] : []),
      ...kernels.map((name) => [link, 'Shared kernel', `${me} and ${them} share definitions from ${esc(name.replace(/^@[^/]+\//, ''))}`]),
    ];
  });
  return rows.length
    ? `<table class="ctx-relationships"><thead><tr><th>Context</th><th>Kind</th><th>How</th></tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="ctx-note">Conformist: uses the other context's contract as it's published. Shared kernel: both use the definitions of one package.</p>`
    : '';
}

function page({ entry, about, needs, sources, neighbors, relationships, others, config }) {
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
        ? `<div class="ctx-legend"><span>→ depends on</span><span style="color:${FLOW_COLOR.event}">${FLOW_MARK.event} listens to its events</span><span style="color:${FLOW_COLOR.api}">${FLOW_MARK.api} calls its API</span><span style="color:${FLOW_COLOR.reference}">${FLOW_MARK.reference} uses its records or schemas</span><span>SK shares definitions</span></div>${neighbors}${relationships}`
        : `<p class="ctx-none">${esc(label)} exchanges no calls, events or references with another context, and shares no kernel.</p>`}
    </section>` : ''}
    ${needs ? `<section id="needs" class="ctx-panel"><h2>What it needs</h2>${needs}</section>` : ''}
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
