/**
 * Each context's Components tab: the web components its packages ship, one
 * at a time, as Storybook's docs pages show them. Each component's
 * attributes and events come from its package's Custom Elements Manifest;
 * each of its stories, in Component Story Format, runs live on the page's
 * own mock, with its description, Storybook's `parameters.docs.description.story`,
 * above it, and Show code, the story's markup as its args are (lib/csf.js).
 */

import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { relative } from 'path';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { sourceLinks, packageFileLink, apiReferencePages } from '../lib/paths.js';
import { esc, titleCase } from '../lib/html.js';
import { renderMarkdown } from '../lib/markdown.js';
import { WEB_COMPONENTS, elementsOf } from '../lib/web-components.js';
import { storiesIn, storyCode } from '../lib/csf.js';

/** The section's folder in the site, its page for a context named for the context. */
export const SECTION = 'web-components';

/** A component's attributes, or its events, as a table; nothing when it has none. */
function table(rows, heads) {
  if (!rows.length) return '';
  return `<table><thead><tr>${heads.map((head) => `<th>${head}</th>`).join('')}</tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** A file's name, linked to where it is when that's known. */
const fileLink = (name, href) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener"><code>${esc(name)}</code></a>` : `<code>${esc(name)}</code>`);

/**
 * Where a story comes from: its own file, the workflow it walks, the
 * component's code, and, filled in as it runs, the words the component shows
 * from the contracts' annotations, each with its key.
 */
function storySources({ story, file }, element, pkg, docs, live) {
  const source = (path) => fileLink(path.split('/').pop(), packageFileLink(docs, pkg.name, path));
  const lines = [];
  if (file && pkg.root) lines.push(`<li>The story: ${source(relative(pkg.root, file).split('\\').join('/'))}</li>`);
  const workflow = story.parameters?.arazzo?.workflowId;
  const arazzo = workflow && docs.find((doc) => doc.type === 'arazzo' && doc.package === pkg.name
    && (doc.content.workflows ?? []).some((each) => each.workflowId === workflow));
  if (arazzo) lines.push(`<li>Its workflow: <code>${esc(workflow)}</code> in ${fileLink(arazzo.relativePath.split('/').pop(), sourceLinks([arazzo])[arazzo.relativePath])}</li>`);
  const module = (pkg.manifest?.modules ?? []).find((each) => (each.declarations ?? []).includes(element));
  if (module) lines.push(`<li>The component: ${source(module.path)}</li>`);
  if (live) lines.push('<li>Its words, from the contracts\' annotations: <span class="story-words-none">shown once it runs</span><ul class="story-words"></ul></li>');
  return `<details class="story-sources"><summary>Where it comes from</summary><ul>${lines.join('')}</ul></details>`;
}

/**
 * One component: what it is, its stories, and its attributes and events. Its
 * stories run live where the site has the components (`live`); else each
 * shows its code alone.
 */
function componentSection(element, stories, pkg, docs, live) {
  const packageName = pkg.name;
  const members = new Map((element.members ?? []).map((m) => [m.name, m]));
  const attributes = (element.attributes ?? []).map((a) => [
    `<code>${esc(a.name)}</code>`,
    a.fieldName ? `<code>${esc(a.fieldName)}</code>` : '',
    a.type?.text ? `<code>${esc(a.type.text)}</code>` : '',
    renderMarkdown(a.description ?? members.get(a.fieldName)?.description ?? ''),
  ]);
  const events = (element.events ?? []).map((e) => [`<code>${esc(e.name)}</code>`, renderMarkdown(e.description ?? '')]);
  const examples = stories.map(({ exportName, story, file }) => `<figure class="story">
      <figcaption>${esc(story.name ?? exportName)}</figcaption>
      ${story.parameters?.docs?.description?.story ? `<div class="story-about">${renderMarkdown(story.parameters.docs.description.story)}</div>` : ''}
      ${storySources({ story, file }, element, pkg, docs, live)}
      ${live ? `<div class="story-live" data-package="${esc(packageName)}" data-component="${esc(element.tagName)}" data-story="${esc(exportName)}" data-attributes="${esc(JSON.stringify(element.attributes ?? []))}"></div>` : ''}
      <details class="story-code"><summary>Show code</summary><pre><code>${esc(storyCode(story, element.tagName, element.attributes))}</code></pre></details>
      ${live && story.parameters?.arazzo ? '<div class="story-run"><nav class="story-steps"></nav><div class="story-stage"></div></div>' : ''}
    </figure>`).join('');
  return `<section class="component" id="${esc(element.tagName)}">
    <h2><code>&lt;${esc(element.tagName)}&gt;</code></h2>
    ${renderMarkdown(element.description ?? '')}
    ${examples}
    ${attributes.length ? `<h3>Attributes</h3>${table(attributes, ['Attribute', 'Property', 'Type', 'Description'])}` : ''}
    ${events.length ? `<h3>Events</h3>${table(events, ['Event', 'Detail and when'])}` : ''}
  </section>`;
}

/**
 * The stories in a package's files, by the component each file's default
 * export names, each with its args merged over the file's, as CSF has them,
 * and the file it's in.
 *
 * @param {string[]} files
 * @returns {Promise<Map<string, Array<{ exportName: string, story: object, file: string }>>>}
 */
async function storiesOf(files) {
  const byComponent = new Map();
  for (const file of files) {
    const { component, stories } = storiesIn(await import(pathToFileURL(file).href));
    byComponent.set(component, [...(byComponent.get(component) ?? []), ...stories.map((each) => ({ ...each, file }))]);
  }
  return byComponent;
}

const STYLE = `
  .component { margin: 0 0 3rem; }
  .component h2 { font-size: 1.3rem; margin: 0 0 .5rem; }
  .component h3 { font-size: .95rem; margin: 1.25rem 0 .5rem; }
  .story { margin: 1rem 0; border: 1px solid var(--color-accent-warm); border-radius: 6px; overflow: hidden; }
  .story figcaption { padding: .5rem .75rem; font-weight: 600; font-size: 13px; background: var(--color-accent-warm-lighter); }
  .story-about { padding: .5rem .75rem 0; font-size: 13px; }
  .story-about p { margin: 0; }
  .story-sources { padding: .25rem .75rem 0; font-size: 13px; }
  .story-sources > summary { cursor: pointer; color: var(--color-secondary); }
  .story-sources ul { margin: .25rem 0; padding-left: 1.25rem; }
  .story-words:empty { display: none; }
  .story-words:not(:empty) + .story-words-none, .story-words-none:has(+ .story-words:not(:empty)) { display: none; }
  .story-run { display: grid; grid-template-columns: minmax(12rem, 18rem) 1fr; gap: 1rem; padding: .75rem; border-top: 1px solid var(--color-accent-warm); background: var(--color-base-lightest); }
  .story-stage { min-width: 0; }
  .story-waiting { margin: 0; color: var(--muted); font-size: 13px; }
  @media (max-width: 700px) { .story-run { grid-template-columns: 1fr; } }
  .story-live { margin: .75rem .75rem 0; padding: 1rem; background: #fff; border: 2px solid var(--color-primary); border-bottom: 0; border-radius: 6px 6px 0 0; }
  .story-code { margin: 0 .75rem .75rem; border: 2px solid var(--color-primary); border-top: 1px dashed var(--color-primary); border-radius: 0 0 6px 6px; background: var(--color-base-lightest); }
  .story-code > summary { padding: .4rem 1rem; cursor: pointer; font-size: 12px; color: var(--color-secondary); }
  .story-code pre { margin: 0; padding: .75rem 1rem; overflow-x: auto; font-size: 12px; border-top: 1px solid var(--color-accent-warm); }
`;

/**
 * Build each context's Components tab, laid out as its other tabs are, for
 * the packages that ship web components; nothing when none does.
 *
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object,
 *   packages: Array<{ name: string, manifest: object|null, stories: string[] }>, live: boolean }} options -
 *   config: the site's settings; packages: from packagesWithComponents
 *   (lib/web-components.js); live: whether the site has the components to
 *   run, web-components.js beside the mock (writeComponents), which takes
 *   the set's clients
 */
export async function build({ contentDir, docs, config, packages, live }) {
  const outputDir = join(contentDir, SECTION);
  rmSync(outputDir, { recursive: true, force: true });
  const byDomain = new Map();
  for (const pkg of packages) {
    if (!pkg.manifest) continue;
    const domains = new Set(docs.filter((doc) => doc.package === pkg.name && doc.domain).map((doc) => doc.domain));
    for (const domain of domains) byDomain.set(domain, [...(byDomain.get(domain) ?? []), pkg]);
  }
  if (!byDomain.size) return;
  mkdirSync(outputDir, { recursive: true });
  for (const [domain, pkgs] of byDomain) {
    const sections = [];
    const elements = [];
    for (const pkg of pkgs) {
      const stories = await storiesOf(pkg.stories);
      for (const element of elementsOf(pkg.manifest)) {
        elements.push(element);
        sections.push(componentSection(element, stories.get(element.tagName) ?? [], pkg, docs, live));
      }
    }
    const navHtml = `<div class="nav-section"><div class="nav-section-label">Components</div>
    ${elements.map((element) => `<a href="#${esc(element.tagName)}" class="nav-link nav-op"><span class="nav-op-path">${esc(element.tagName)}</span></a>`).join('')}
  </div>`;
    const mainHtml = `<div id="sign-in-ask"></div>
  ${sections.join('\n')}`;
    // What runs the stories: the page's own mock, and the components with the
    // set's clients; and where a step's files and operations are, as on the
    // scenarios page.
    const links = JSON.stringify({ sources: sourceLinks(docs), apiReference: { href: '../api-reference/', pages: apiReferencePages(contentDir) } });
    const runs = live ? `<script type="application/json" id="story-links">${links.replace(/</g, '\\u003c')}</script>
<script src="../mock/mock.js"></script>
<script src="../${WEB_COMPONENTS}"></script>
<script type="module">
// Classic scripts beside the page define both, so it works opened from disk.
const { runOwnMock, showStories, TOUR_STYLE } = globalThis.BlueprintMock;
// The walkthrough's own styles, for each story's workflow.
document.head.append(Object.assign(document.createElement('style'), { textContent: TOUR_STYLE }));
// The picked environment's mock, the page's own, with its own Activity log.
const { site, where, mock, restart } = await runOwnMock({
  scope: new URL('../mock/', location.href).href, log: 'components', askIn: document.getElementById('sign-in-ask'),
});
const links = JSON.parse(document.getElementById('story-links').textContent);
showStories(document, { components: globalThis.BlueprintComponents, contracts: site.contracts, mock, where, restart, links });
</script>` : '';
    writeFileSync(join(outputDir, `${domain}.html`), twoColumnPage({
      title: `${config.name} — ${titleCase(domain)} components`,
      breadcrumbs: [],
      headerHtml: '',
      contextEnd: `${elements.length} component${elements.length === 1 ? '' : 's'}`,
      navHtml,
      mainHtml: mainHtml + runs,
      navSearch: true,
      // Tables and code as the other reference pages have them.
      extraStyle: `${CONTENT_STYLE}\n    #content { font-size: 14px; line-height: 1.5; }${STYLE}`,
    }));
  }
  console.error(`Components: ${[...byDomain.keys()].join(', ')} → ${outputDir}`);
}
