/**
 * A context's overview: what it is, from its doc, and
 * a card for each of its other pages, as the site's menu lists them; then
 * the domains it exchanges calls and events with or shares a kernel with,
 * and how each relates to it. What its package needs and adds, and its
 * files, are on its Docs page (package-docs.js), for whoever packages it. It's the first of the context's pages in
 * the site's menu (lib/site-menu.js), which fills in the cards once every
 * section is built.
 *
 * A context is a domain, the `x-domain` its documents declare, however the
 * set is split into packages.
 */

import { domainName } from '../lib/names.js';
import { folderOf } from '../lib/config.js';
import { COLORS } from '../lib/theme.js';
import { esc, pageTitle } from '../lib/html.js';
import { CARDS_STYLE } from '../lib/cards.js';
import { DOMAIN_CARDS } from '../lib/site-menu.js';
import { twoColumnPage, CONTENT_STYLE, MORE_STYLE, restHtml } from '../lib/layout.js';
import { neighborsSvg, FLOW_COLOR, FLOW_MARK, lineSample } from './render.js';
import { relationshipsOf, dependencies } from './relationships.js';
import { PLATFORM } from './resolve-config.js';
import { docLinks, docSections, domainDoc, onOverview, relinked } from '../package-docs.js';
import { renderMarkdown } from '../lib/site-pages.js';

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
  const linkFor = docLinks(docs, config);
  return new Map(domains.map((entry) => [entry.id, page({
    entry,
    ...fromDoc(docs, domainName(entry.id), (href, found) => linkFor(href, { ...found, page: `${folderOf('overview')}/domain_${entry.id}.html` })),
    config,
    neighbors: neighborsSvg(mapConfig, entry.id),
    legend: legend(relationshipsOf(mapConfig, entry.id)),
    relationships: relationshipList(entry, relationshipsOf(mapConfig, entry.id), domains),
    // The set's other domains. The platform, the framework's domain in every
    // set, isn't one of them, and has none: it's after them in the site's menu (site-menu.js).
    others: entry.id === PLATFORM ? [] : domains.filter((d) => d.id !== entry.id && d.id !== PLATFORM),
  })]));
}

/**
 * What a domain's own doc says for every reader, as the docs conventions give
 * it: its Overview, what it does and what you can build with it, and its
 * Limits, after the cards. The Overview shows whole, as it's one or two
 * paragraphs; an older doc's "What happens during …" folds behind More after
 * it. Their links go where they do on a Docs page (package-docs.js), from
 * this page; one to nothing it can find is shown as its text.
 *
 * @param {(href: string, found: { pkg: object, file: string }) => string|null} linkFor
 * @returns {{ overview: string|null, limits: string|null }}
 */
function fromDoc(docs, domain, linkFor) {
  const found = domainDoc(docs, domain);
  if (!found) return { overview: null, limits: null };
  const { sections } = docSections(found.markdown);
  const html = (markdown) => relinked(renderMarkdown(markdown), (href) => linkFor(href, found));
  const shown = sections.find((section) => section.title === 'Overview')?.markdown.trim();
  const happens = sections.find((section) => section.title.startsWith('What happens'));
  const limits = sections.find((section) => section.title === 'Limits');
  const more = happens ? [`### ${happens.title}`, happens.markdown.trim()].join('\n\n') : '';
  return {
    overview: shown ? `${html(shown)}${more ? restHtml(shown, more, html(more)) : ''}` : null,
    limits: limits ? html(limits.markdown.trim()) : null,
  };
}

const STYLE = `
  .ctx-panel p, .ctx-panel li { font-size:var(--text); line-height:1.65; }
  .ctx-panel p:not(:last-child) { margin:0 0 0.75rem; }
  .ctx-panel ol, .ctx-panel ul { padding-left:1.5rem; margin:0 0 1rem; }
  .ctx-panel li { margin:0.25rem 0; }
  .ctx-panel { margin:0 0 2.25rem; max-width:52rem; }
  .ctx-panel h2 { font-size:1.15rem; font-weight:800; color:${COLORS.heading}; margin:0 0 0.6rem; }
  .ctx-intro { color:${COLORS.textLight}; margin:-6px 0 12px; }
  .ctx-legend { display:flex; align-items:baseline; font-size:var(--text-xs); color:${COLORS.textLight}; margin-bottom:6px; }
  .ctx-legend b { color:${COLORS.text}; flex:none; width:5.5rem; }
  .ctx-legend > div { display:flex; flex-wrap:wrap; gap:6px 16px; }
  .ctx-legend span { display:inline-flex; align-items:center; gap:6px; }
  .ctx-none { font-size:var(--text-sm); color:${COLORS.textLight}; }
  .ctx-relationships { font-size:var(--text-sm); border-collapse:collapse; margin-top:12px; width:100%; }
  .ctx-relationships th { text-align:left; font-weight:700; color:${COLORS.textLight}; padding:4px 16px 4px 0; }
  .ctx-relationships td { padding:4px 16px 4px 0; border-top:1px solid ${COLORS.sandDark}; }
`;

/**
 * What a context map's lines and marks mean, only those it draws: each
 * relationship, by Domain-Driven Design's name for it, and how one domain
 * depends on another.
 */
function legend(partners) {
  const all = [...partners.values()];
  const flows = all.flatMap(({ kernels, ...byKind }) => Object.values(byKind).flat());
  const kinds = [
    flows.length && `<span>${lineSample('conformist')} Conformist: depends on the other domain, using its contract as published</span>`,
    all.some(({ kernels }) => kernels.length) && `<span>${lineSample('shared-kernel')} Shared kernel: both use the same definitions, such as schemas in a package of their own, which no domain owns</span>`,
  ].filter(Boolean);
  const hows = [
    ['event', 'listens to its events'], ['api', 'calls its API'], ['reference', 'uses its resources, schemas or registries'],
  ].filter(([type]) => flows.some((flow) => flow.type === type))
    .map(([type, text]) => `<span style="color:${FLOW_COLOR[type]}">${FLOW_MARK[type]} ${text}</span>`);
  return (kinds.length ? `<div class="ctx-legend"><b>Relationship</b><div>${kinds.join('')}</div></div>` : '')
    + (hows.length ? `<div class="ctx-legend"><b>How</b><div>${hows.join('')}</div></div>` : '');
}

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
    ? `<table class="ctx-relationships"><thead><tr><th>Domain</th><th>Relationship</th><th>How</th></tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '';
}

function page({ entry, overview, limits, neighbors, legend, relationships, others, config }) {
  const label = entry.label;
  // What it is, from its doc, or as the home page's card says without one;
  // and its other pages as cards, filled in with the site's menu.
  const mainHtml = `
    <section id="overview" class="ctx-panel">${overview ?? `<p>${esc(entry.description ?? '')}</p>`}</section>
    ${DOMAIN_CARDS}
    ${limits ? `<section id="limits" class="ctx-panel"><h2>Limits</h2>${limits}</section>` : ''}
    ${others.length ? `<section id="relationships" class="ctx-panel">
      <h2>Context map</h2>
      <p class="ctx-intro">How ${esc(label)} relates to other domains.</p>
      ${neighbors
        ? `${legend}${neighbors}${relationships}`
        : `<p class="ctx-none">${esc(label)} doesn't depend on another domain, no other domain depends on it, and it shares no definitions with one.</p>`}
    </section>` : ''}
`;

  return twoColumnPage({
    title: esc(pageTitle(config, label)),
    breadcrumbs: [],
    headerHtml: '',
    // No menu of its own: the site's menu is the page's, as the mockup has it.
    navHtml: '',
    mainHtml,
    navWidth: 200,
    extraStyle: `${CONTENT_STYLE}${STYLE}${CARDS_STYLE}${MORE_STYLE}`,
  });
}
