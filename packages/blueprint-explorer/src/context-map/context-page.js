/**
 * A context's overview: what it is, from its doc, and
 * a card for each of its other pages, as the site's menu lists them; then, for
 * whoever packages contracts, the domains it exchanges calls and events with
 * or shares a kernel with, and how each relates to it, what it needs and
 * adds, and the files it's made from. It's the first of the context's pages in
 * the site's menu (lib/site-menu.js), which fills in the cards once every
 * section is built.
 *
 * A context is a domain, the `x-domain` its documents declare, however the
 * set is split into packages.
 */

import { domainName } from '../lib/names.js';
import { COLORS } from '../lib/theme.js';
import { esc } from '../lib/html.js';
import { CARDS_STYLE } from '../lib/cards.js';
import { DOMAIN_CARDS } from '../lib/site-menu.js';
import { sectionSettings } from '../lib/config.js';
import { twoColumnPage, CONTENT_STYLE, MORE_STYLE } from '../lib/layout.js';
import { neighborsSvg, FLOW_COLOR, FLOW_MARK, lineSample } from './render.js';
import { relationshipsOf, dependencies } from './relationships.js';
import { contextAbout } from './context-about.js';
import { PLATFORM } from './resolve-config.js';
import { readFileSync } from 'fs';
import { join } from 'path';
import { packagesWithDocs, frontMatter } from '../package-docs.js';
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
  // What a domain's package needs, adds and is made of, for whoever packages
  // contracts, which a site for the services' callers can leave out (sections.overview.package-details).
  const packaging = sectionSettings(config, 'overview')['package-details'] !== false;
  const about = (entry) => {
    const found = contextAbout({ docs, config, domain: domainName(entry.id) });
    return packaging ? found : { ...found, needs: null, adds: null, files: null };
  };
  return new Map(domains.map((entry) => [entry.id, page({
    entry,
    ...about(entry),
    ...fromDoc(docs, domainName(entry.id)),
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
 * What a domain's own doc says first, which the docs conventions give every
 * domain doc: its Overview, on what the domain owns, and "What happens
 * during …", numbered steps in plain language. The Overview's first paragraph
 * shows, the rest behind More, as a long description's does. Links in them
 * are written for the doc, so they're shown as their text here.
 *
 * @returns {{ overview: string|null }}
 */
function fromDoc(docs, domain) {
  const names = [`${domain}.md`, `${domain}-architecture.md`];
  for (const pkg of packagesWithDocs(docs)) {
    const file = names.find((name) => pkg.files.includes(name));
    if (!file) continue;
    const { markdown: body } = frontMatter(readFileSync(join(pkg.dir, file), 'utf8'));
    const sections = body.split(/^## /m).slice(1).map((section) => {
      const [title, ...rest] = section.split('\n');
      return { title: title.trim(), markdown: rest.join('\n') };
    });
    const html = (markdown) => renderMarkdown(markdown).replace(/<a href="(?!https?:)[^"]*">([\s\S]*?)<\/a>/g, '$1');
    const [first, ...rest] = sections.find((section) => section.title === 'Overview')?.markdown.trim().split(/\n\s*\n/) ?? [];
    const happens = sections.find((section) => section.title.startsWith('What happens'));
    const more = [...rest, ...(happens ? [`### ${happens.title}`, happens.markdown.trim()] : [])].join('\n\n');
    return {
      overview: first ? `${html(first)}${more ? `<details class="more"><summary>More</summary>${html(more)}</details>` : ''}` : null,
    };
  }
  return { overview: null };
}

const STYLE = `
  .ctx-panel p, .ctx-panel li { font-size:var(--text); line-height:1.65; }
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
  .ctx-tree { border-collapse:collapse; margin:0 0 .75rem; width:auto; }
  .ctx-tree td { padding:2px 0; border:none; vertical-align:top; line-height:1.6; }
  .ctx-tree .ctx-file { font-family:var(--font-mono); font-size:var(--code-sm); padding-right:2rem; }
  .ctx-tree .ctx-about { font-size:var(--text-sm); color:${COLORS.textLight}; min-width:18rem; }
  .ctx-tree tr:hover td { background:none; }
  .ctx-tree tr:target td { background:${COLORS.lightYellow}; }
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

function page({ entry, overview, needs, adds, files, neighbors, legend, relationships, others, config }) {
  const label = entry.label;
  // What it is, from its doc, or as the home page's card says without one;
  // and its other pages as cards, filled in with the site's menu.
  const mainHtml = `
    <section id="overview" class="ctx-panel">${overview ?? `<p>${esc(entry.description ?? '')}</p>`}</section>
    ${DOMAIN_CARDS}
    ${others.length ? `<section id="relationships" class="ctx-panel">
      <h2>Context map</h2>
      <p class="ctx-intro">How ${esc(label)} relates to other domains.</p>
      ${neighbors
        ? `${legend}${neighbors}${relationships}`
        : `<p class="ctx-none">${esc(label)} doesn't depend on another domain, no other domain depends on it, and it shares no definitions with one.</p>`}
    </section>` : ''}
    ${needs ? `<section id="needs" class="ctx-panel"><h2>What it needs</h2>${needs}</section>` : ''}
    ${adds ? `<section id="adds" class="ctx-panel"><h2>What it adds to the build</h2>${adds}</section>` : ''}
    ${files ? `<section id="files" class="ctx-panel"><h2>Files</h2>${files}</section>` : ''}
`;

  return twoColumnPage({
    title: `${esc(config.name)} — ${esc(label)}`,
    breadcrumbs: [],
    headerHtml: '',
    // No menu of its own: the site's menu is the page's, as the mockup has it.
    navHtml: '',
    mainHtml,
    navWidth: 200,
    extraStyle: `${CONTENT_STYLE}${STYLE}${CARDS_STYLE}${MORE_STYLE}`,
  });
}
