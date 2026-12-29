/**
 * try-it/build.js
 *
 * Builds the Scenarios page into <contentDir>/scenarios/: the set's Arazzo
 * scenarios, played a step at a time against the mock server running in the
 * page, derived from the contract set. The page runs the mock
 * try-it/build-mock.js writes into <contentDir>/mock/.
 *
 * Beside the page goes tours.json, the scenarios the page offers, for
 * the hub's card to link to each with `index.html#tour=<path>`; and a page
 * for each context with scenarios about it (toursAbout), `CONTEXT.html`, the
 * same page offering only those, for the context's Scenarios tab.
 *
 * And on the API reference, each call a guide's steps make gets "In the
 * guides", linking to the sections that make it (inTheGuides).
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { fileNameOf, sourceLink } from '../lib/paths.js';
import { breadcrumb, esc, SITE_BAR, titleCase } from '../lib/html.js';
import { apiPageIndex, eventPages, GUIDES_MARKER } from '../lib/api-pages.js';
import { eventsOf } from '../lib/events.js';
import { docOf } from '../lib/site-menu.js';
import { MENU_STYLE } from '../lib/layout.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[] }} opts -
 *   docs: the build, which the page releases
 */
export function build({ contentDir, docs }) {
  const outputDir = join(contentDir, 'scenarios');
  rmSync(outputDir, { recursive: true, force: true });

  // The page only for a set that has scenarios to play.
  const tours = toursIn(docs);
  if (!tours.length) return;
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'tours.json'), JSON.stringify(tours));

  // Where each contract file is in its package's repository, by its path in
  // the set, so a step can link to the file it ran (sourceLink).
  const sourceLinks = Object.fromEntries(docs.flatMap((doc) => {
    const link = sourceLink(doc);
    return link ? [[doc.relativePath, link]] : [];
  }));
  // Each operation's API reference page, `domain method path` → page, so a
  // step can link to its operation's page, when the site built them.
  const apiPages = existsSync(join(contentDir, 'api-reference'))
    ? Object.fromEntries(apiPageIndex(docs.filter((doc) => doc.type === 'openapi')))
    : {};
  // Each event's row in the API reference, by its type, for a step that
  // sends or receives one; and each domain's doc, for a scenario about it.
  const eventPageOf = eventPages(docs.filter((doc) => doc.type === 'openapi'));
  const eventPagesByType = existsSync(join(contentDir, 'api-reference'))
    ? Object.fromEntries([...eventsOf(docs.filter((doc) => doc.type === 'asyncapi')).keys()]
      .map((type) => [type, eventPageOf(type)]).filter(([, page]) => page).map(([type, page]) => [type, `../api-reference/${page}`]))
    : {};
  const docsPages = Object.fromEntries([...new Set(docs.map((doc) => doc.domain).filter(Boolean))].flatMap((domain) =>
    docOf(contentDir, domain).map(({ page }) => [domain, { label: `${titleCase(domain)} docs`, href: `../${page}` }])));
  // The same way back to the explorer every other page has.
  const crumbs = breadcrumb([{ label: 'Scenarios' }]);
  const template = readFileSync(join(__dirname, 'page.html'), 'utf8');
  // The page, offering every scenario or only those named (`only`).
  const page = (only = null) => {
    const pageConfig = JSON.stringify({ sourceLinks, firstTour: only ? only[0] : null, apiPages, eventPages: eventPagesByType, docsPages, only });
    // The bar across the top, and the breadcrumbs at the top of the page's column, as every page has them (layout.js).
    return template.replace('</style>', () => `${MENU_STYLE}\n</style>`).replace('<body>', () => `<body>\n${SITE_BAR}`)
      .replace('<header id="masthead">', () => `<header id="masthead">${crumbs.replace(SITE_BAR, '')}`).replace(
      '<script type="module">',
      () => `<script type="application/json" id="page-config">${pageConfig.replace(/</g, '\\u003c')}</script>\n` +
        '<script src="../mock/mock.js"></script>\n<script type="module">',
    );
  };
  writeFileSync(join(outputDir, 'index.html'), page());
  const domains = [...new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain).map((doc) => doc.domain))];
  for (const domain of domains) {
    const about = toursAbout(docs, domain);
    if (about.length) writeFileSync(join(outputDir, `${domain}.html`), page(about.map((tour) => tour.path)));
  }
  inTheGuides(contentDir, docs);

  console.error(`Scenarios: ${tours.length} → ${outputDir}`);
}

/**
 * The scenarios the page offers, as it finds them: every Arazzo
 * document but one that others name as a source of type arazzo, which holds
 * workflows they run inside their own steps.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {{ path: string, title: string }[]}
 */
export function toursIn(docs) {
  const arazzo = docs.filter((doc) => doc.type === 'arazzo');
  const runIn = new Set(arazzo.flatMap((doc) => (doc.content.sourceDescriptions ?? [])
    .filter((source) => source.type === 'arazzo').map((source) => fileNameOf(source.url))));
  return arazzo
    .filter((doc) => !runIn.has(fileNameOf(doc.relativePath)))
    .map((doc) => ({ path: doc.relativePath, title: doc.content.info?.title ?? fileNameOf(doc.relativePath) }));
}

/**
 * Where a guide's steps call each operation, by its operationId, as the
 * Scenarios page finds a step's call: the guide and the section of it the
 * step shows in. A workflow another step runs shows inside that step, so its
 * calls are that step's section's.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {Map<string, { tour: string, title: string, section: string, name: string }[]>}
 */
export function guideCalls(docs) {
  const calls = new Map();
  for (const tour of toursIn(docs)) {
    const workflows = docs.find((doc) => doc.relativePath === tour.path)?.content?.workflows ?? [];
    // The sections that show a workflow: its own, or those of the steps that run it.
    const shownIn = (workflow, seen = new Set()) => {
      if (seen.has(workflow.workflowId)) return [];
      seen.add(workflow.workflowId);
      const runBy = workflows.filter((other) => (other.steps ?? []).some((step) => step.workflowId === workflow.workflowId));
      return runBy.length ? runBy.flatMap((other) => shownIn(other, seen)) : [workflow];
    };
    for (const workflow of workflows) {
      for (const step of workflow.steps ?? []) {
        if (!step.operationId) continue;
        const id = String(step.operationId).replace(/^\$sourceDescriptions\.[^.]+\./, '');
        for (const section of shownIn(workflow)) {
          const found = calls.get(id) ?? [];
          if (!found.some((each) => each.tour === tour.path && each.section === section.workflowId)) {
            found.push({ tour: tour.path, title: tour.title, section: section.workflowId, name: section.summary ?? section.workflowId });
          }
          calls.set(id, found);
        }
      }
    }
  }
  return calls;
}

/**
 * Fill in "In the guides" on each API reference page's calls: a link to each
 * section of the domain's guides whose steps make the call, opening its
 * guide there. A call no guide makes has none.
 *
 * @param {string} contentDir
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 */
function inTheGuides(contentDir, docs) {
  const dir = join(contentDir, 'api-reference');
  if (!existsSync(dir)) return;
  const calls = guideCalls(docs);
  // Each page's domain, and the guides its domain's Scenarios page offers.
  const domainOfPage = new Map([...apiPageIndex(docs.filter((doc) => doc.type === 'openapi'))]
    .map(([key, page]) => [`${page}.html`, key.split(' ')[0]]));
  const offered = new Map();
  const marker = new RegExp(`${GUIDES_MARKER.open('([^ ]+)')}${GUIDES_MARKER.close}`, 'g');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.html'))) {
    const domain = domainOfPage.get(file);
    if (!domain) continue;
    if (!offered.has(domain)) offered.set(domain, new Set(toursAbout(docs, domain).map((tour) => tour.path)));
    const html = readFileSync(join(dir, file), 'utf8');
    const filled = html.replace(marker, (whole, id) => {
      const used = (calls.get(id) ?? []).filter((call) => offered.get(domain).has(call.tour));
      if (!used.length) return whole;
      const links = used.map((call) => {
        const href = `../scenarios/${domain}.html#tour=${encodeURIComponent(call.tour)}&section=${encodeURIComponent(call.section)}`;
        return `<li><a href="${esc(href)}">${esc(call.title)}: ${esc(call.name)}</a></li>`;
      }).join('');
      return `${GUIDES_MARKER.open(id)}<div class="op-section guides-section"><h4 class="op-h">In the guides</h4><ul class="guide-links">${links}</ul></div>${GUIDES_MARKER.close}`;
    });
    if (filled !== html) writeFileSync(join(dir, file), filled);
  }
}

/**
 * The scenarios about a context: those that call its APIs. Each lists them in
 * sourceDescriptions, but for one it marks x-internal, which it only uses
 * along the way. A scenario that spans contexts is about each it calls.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @param {string} domain - As the documents name it, such as `decision-support`
 * @returns {{ path: string, title: string }[]}
 */
export function toursAbout(docs, domain) {
  const files = new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain === domain).map((doc) => fileNameOf(doc.relativePath)));
  return toursIn(docs).filter((tour) => docs.find((doc) => doc.relativePath === tour.path)?.content?.sourceDescriptions
    ?.some((source) => source.type === 'openapi' && source['x-internal'] !== true && files.has(fileNameOf(source.url))));
}
