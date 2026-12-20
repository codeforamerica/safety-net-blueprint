/**
 * What a context's overview says about it: its APIs' descriptions, the
 * records it holds, the scenarios and playground that show it working, what
 * it needs from whoever uses it, and the files it's made from. A context is a domain, the `x-domain` its documents declare.
 */

import { COLORS } from '../lib/theme.js';
import { esc } from '../lib/html.js';
import { renderMarkdown } from '../lib/markdown.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { specSourcePairs, ownFiles } from '../lib/paths.js';
import { parseDataModel } from '../lib/field-inventory.js';
import { loadRegistries, registryPage } from '../lib/registries.js';
import { POINTER } from '../lib/hidden-sections.js';
import { NEEDS_ENVIRONMENTS } from '../lib/environment-script.js';
import { toursIn } from '../try-it/build.js';
import { conversationDomain } from '../playground/build.js';

/** A path or URL's file name. */
const fileOf = (path) => String(path ?? '').split(/[?#]/)[0].split('/').pop();

/**
 * @param {object} opts
 * @param {string} [opts.contentDir] - The site, with its data dictionaries built, which the records link into
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} opts.config - The site's settings
 * @param {string} opts.domain - As the documents name it, such as `decision-support`
 * @returns {{ about: string, needs: string, sources: string }} HTML for the overview's sections; empty when it has none
 */
export function contextAbout({ contentDir, docs, config, domain }) {
  const apis = docs.filter((doc) => doc.type === 'openapi' && (doc.content?.info?.['x-domain'] ?? doc.domain) === domain);
  const files = new Set(apis.map((doc) => fileOf(doc.relativePath)));

  // The APIs its packages wrote: not one a generator made from another
  // contract, such as a rules API, whose description says how it was made,
  // nor an adapter, which is an outside service's.
  const own = ownFiles(docs);
  const written = apis.filter((doc) => own(doc) && !doc.adapter);

  // Each one's description, under its title when there are several.
  const described = written.filter((doc) => doc.content?.info?.description);
  const descriptions = described.map((doc) => {
    const { title, description } = doc.content.info;
    return described.length === 1
      ? `<div style="max-width:720px;">${renderMarkdown(description)}</div>`
      : `<div style="max-width:720px;margin-bottom:1rem;"><h3 style="font-size:0.875rem;font-weight:800;color:${COLORS.darkBlue};margin-bottom:0.25rem;">${esc(title ?? fileOf(doc.relativePath))}</h3>${renderMarkdown(description)}</div>`;
  }).join('');

  // The scenarios that call its APIs: each lists them in sourceDescriptions,
  // but for one it marks x-internal, which it only uses along the way.
  const scenarios = toursIn(docs).filter((tour) => docs.find((d) => d.relativePath === tour.path)?.content?.sourceDescriptions
    ?.some((source) => source.type === 'openapi' && source['x-internal'] !== true && files.has(fileOf(source.url))));
  // And the playground's conversation, for the APIs of the context it's
  // part of (playground/build.js), to try it live.
  const conversation = config.playground?.moments?.conversation ? conversationDomain(docs) : null;
  const tryLive = conversation && apis.some((doc) => doc.domain === conversation && !doc.adapter)
    ? ` <a ${POINTER} ${NEEDS_ENVIRONMENTS} href="../playground/conversation.html">Try it live in the playground</a>`
    : '';
  const seeIt = scenarios.length || tryLive
    ? `<p style="margin:.5rem 0 0;font-size:14px;">${scenarios.length ? `<span ${POINTER} ${NEEDS_ENVIRONMENTS}>See it work: ${scenarios.map(({ path, title }) => `<a href="../scenarios/index.html#tour=${encodeURIComponent(path)}">${esc(title)}</a>`).join(', ')}.</span>` : ''}${tryLive}</p>`
    : '';

  const sources = specSourcePairs(domain, docs).map(([label, file, href]) =>
    `<li>${esc(label)}: ${href ? `<a href="${esc(href)}"><code>${esc(file)}</code></a>` : `<code>${esc(file)}</code>`}</li>`).join('');

  const held = records(contentDir, domain, written);

  return {
    about: descriptions || held || seeIt ? `${descriptions}${held}${seeIt}` : '',
    needs: needs(docs, domain, new Set(apis.map((doc) => doc.package))),
    sources: sources ? `<ul style="list-style:none;padding:0;margin:0;font-size:13px;line-height:1.9;">${sources}</ul>` : '',
  };
}

/**
 * What a context needs from whoever uses it: the settings its package takes,
 * from the package's settings schema, and the lists it declares with no
 * entries of its own, for the packages and the set that use it to fill, each
 * with what they've added.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {string} domain - The context, as the documents name it
 * @param {Set<string>} owners - The packages its APIs are in
 * @returns {string} HTML, or empty when it needs nothing
 */
function needs(docs, domain, owners) {
  const set = docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml');
  const who = (name) => (name && name === set?.package ? 'this set' : esc(name ?? 'this set'));

  const settings = [...owners].flatMap((name) => {
    const url = docs.find((doc) => doc.type === 'package' && doc.package === name && doc !== set)?.content?.settingsSchema;
    const schema = url && docs.find((doc) => doc.url === url || doc.content?.$id === url)?.content;
    const given = set?.content?.packages?.[name] ?? {};
    return Object.entries(schema?.properties ?? {}).map(([key, property]) =>
      `<li><code>${esc(key)}</code>${property?.description ? `: ${esc(property.description)}` : ''}${key in given ? ` This set gives <code>${esc(JSON.stringify(given[key]))}</code>.` : ''}</li>`);
  });

  const lists = [...loadRegistries(docs)]
    .filter(([, registry]) => registry.domain === domain
      && registry.files.some((file) => owners.has(file.package) && !Object.keys(file.content.entries ?? {}).length))
    .map(([key, registry]) => {
      const description = registry.files.find((file) => owners.has(file.package) && file.content.description)?.content.description;
      const added = [...registry.entries.keys()].map((id) => `<code>${esc(id)}</code> from ${who(registry.addedBy.get(id))}`);
      return `<li><a href="../annotations-explorer/${registryPage(key)}">${esc(registry.type)}</a>${description ? `: ${esc(description.trim())}` : ''}<br>Added: ${added.length ? added.join(', ') : 'nothing yet'}</li>`;
    });

  const list = (items) => `<ul style="padding-left:1.25rem;margin:.25rem 0 .75rem;font-size:14px;line-height:1.7;">${items.join('')}</ul>`;
  return [
    settings.length ? `<p style="margin:0;font-size:14px;">Settings, which a set gives under <code>packages</code> in its <code>blueprint.yaml</code>:</p>${list(settings)}` : '',
    lists.length ? `<p style="margin:0;font-size:14px;">Lists it leaves for the packages and the set that use it to fill, with what they've added:</p>${list(lists)}` : '',
  ].join('');
}

/**
 * The records a context holds, its APIs' resources, each linking to its
 * section of the context's data dictionary when it has one.
 *
 * @param {string|undefined} contentDir - The site, with its data dictionaries built
 * @param {string} domain - The context, as the documents name it
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apis - Its APIs
 * @returns {string} HTML, or empty when it holds none
 */
function records(contentDir, domain, apis) {
  const names = [...new Set(apis.flatMap((doc) => (doc.model?.resources ?? []).map((resource) => resource.name)).filter(Boolean))];
  if (!names.length) return '';
  const inventory = contentDir && join(contentDir, 'data-dictionaries', `${domain}-field-inventory.yaml`);
  const sections = new Set(inventory && existsSync(inventory) ? parseDataModel(inventory).map((section) => section.name) : []);
  const link = (name) => sections.has(name)
    ? `<a href="../data-dictionaries/${esc(domain)}.html#sec-${esc(name)}">${esc(name)}</a>`
    : esc(name);
  return `<p style="margin:.5rem 0 0;font-size:14px;">Records: ${names.map(link).join(', ')}.</p>`;
}
