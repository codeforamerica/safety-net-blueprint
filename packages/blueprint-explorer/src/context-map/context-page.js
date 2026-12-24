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
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { neighborsSvg, FLOW_COLOR, FLOW_MARK, lineSample } from './render.js';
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
    legend: legend(relationshipsOf(mapConfig, entry.id)),
    relationships: relationshipList(entry, relationshipsOf(mapConfig, entry.id), domains),
    others: domains.filter((d) => d.id !== entry.id),
  })]));
}

const STYLE = `
  .ctx-panel p { font-size:14px; line-height:1.6; }
  .ctx-panel { background:${COLORS.white}; border:1px solid ${COLORS.sandDark}; border-radius:8px; padding:16px 20px; margin-bottom:16px; }
  .ctx-panel h2 { font-size:15px; margin:0 0 12px; }
  .ctx-intro { color:${COLORS.textLight}; margin:-6px 0 12px; }
  .ctx-legend { display:flex; align-items:baseline; font-size:12px; color:${COLORS.textLight}; margin-bottom:6px; }
  .ctx-legend b { color:${COLORS.text}; flex:none; width:5.5rem; }
  .ctx-legend > div { display:flex; flex-wrap:wrap; gap:6px 16px; }
  .ctx-legend span { display:inline-flex; align-items:center; gap:6px; }
  .ctx-none { font-size:13px; color:${COLORS.textLight}; }
  .ctx-tree { border-collapse:collapse; margin:0 0 .75rem; width:auto; }
  .ctx-tree td { padding:2px 0; border:none; vertical-align:top; line-height:1.6; }
  .ctx-tree .ctx-file { font-family:var(--font-mono); font-size:12.5px; padding-right:2rem; }
  .ctx-tree .ctx-about { font-size:13px; color:${COLORS.textLight}; min-width:18rem; }
  .ctx-tree tr:hover td { background:none; }
  .ctx-tree tr:target td { background:${COLORS.lightYellow}; }
  .ctx-relationships { font-size:13px; border-collapse:collapse; margin-top:12px; width:100%; }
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

function page({ entry, about, needs, adds, files, neighbors, legend, relationships, others, config }) {
  const label = entry.label;
  // The page's sections, as other pages list what's on them; its header has
  // the context's other pages.
  const sections = [
    about && ['about', 'About'],
    others.length && ['relationships', 'Context map'],
    needs && ['needs', 'What it needs'],
    adds && ['adds', 'What it adds to the build'],
    files && ['files', 'Files'],
  ].filter(Boolean);
  const navHtml = `
    ${sections.length ? `<div class="nav-section">
      <div class="nav-section-label">${esc(label)}</div>
      ${sections.map(([id, title]) => `<a class="nav-link" href="#${id}">${title}</a>`).join('\n      ')}
    </div>` : ''}
    ${others.length ? `<div class="nav-section">
      <div class="nav-section-label">Other domains</div>
      ${others.map((d) => `<a class="nav-link" href="domain_${d.id}.html">${esc(d.label)}</a>`).join('\n      ')}
    </div>` : ''}`;

  const mainHtml = `
    ${about ? `<section id="about" class="ctx-panel"><h2>About</h2>${about}</section>` : ''}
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
    ${others.length ? '' : siteFooter(config)}`;

  return twoColumnPage({
    title: `${esc(config.name)} — ${esc(label)}`,
    breadcrumbs: [],
    // The only context's overview is the home page (hub.js), with the site's header and footer.
    headerHtml: others.length ? '' : siteHeader(config, '../'),
    navHtml,
    mainHtml,
    navWidth: 200,
    navSearch: true,
    extraStyle: `${CONTENT_STYLE}${STYLE}`,
  });
}
