/**
 * What a context's overview says about it: its APIs' descriptions, the
 * records it holds, the scenarios and playground that show it working, what
 * it needs from whoever uses it, what its packages add to the build, and its
 * package's files, which the rest link to. A context is a domain, the `x-domain` its documents declare.
 */

import { typeDescription } from '@codeforamerica/blueprint-core';
import { COLORS } from '../lib/theme.js';
import { esc, firstSentence, registryPageHref, titleCase } from '../lib/html.js';
import { renderMarkdown } from '../lib/markdown.js';
import { existsSync } from 'node:fs';
import yaml from 'js-yaml';
import { join, posix } from 'node:path';
import { fileNameOf, ownFiles, sourceLink } from '../lib/paths.js';
import { parseDataModel } from '../lib/field-inventory.js';
import { loadRegistries } from '../lib/registries.js';
import { POINTER } from '../lib/hidden-sections.js';
import { allHidden } from '../lib/api-pages.js';
import { hiddenResources } from '../lib/config.js';
import { NEEDS_ENVIRONMENTS } from '../lib/environment-script.js';
import { toursAbout } from '../try-it/build.js';
import { demoPackages, demoPage } from '../playground/build.js';

/** A path or URL's file name. */

/**
 * @param {object} opts
 * @param {string} [opts.contentDir] - The site, with its data dictionaries built, which the records link into
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} [opts.config] - The site's settings, which may hide resources (domains.NAME.resources)
 * @param {string} opts.domain - As the documents name it, such as `decision-support`
 * @returns {{ about: string, needs: string, adds: string, files: string }} HTML for the overview's sections; empty when it has none
 */
export function contextAbout({ contentDir, docs, config = {}, domain }) {
  // Its APIs, but one whose resources the settings all hide.
  const hidden = hiddenResources(config);
  const apis = docs.filter((doc) => doc.type === 'openapi' && (doc.content?.info?.['x-domain'] ?? doc.domain) === domain && !allHidden(doc, hidden));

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
      ? `<div>${renderMarkdown(description)}</div>`
      : `<div style="margin-bottom:1rem;"><h3 style="font-size:var(--text);font-weight:800;color:${COLORS.heading};margin-bottom:0.25rem;">${esc(title ?? fileNameOf(doc.relativePath))}</h3>${renderMarkdown(description)}</div>`;
  }).join('');

  // The scenarios that call its APIs.
  const scenarios = toursAbout(docs, domain);
  // And the demos its package offers, to try it live in the playground
  // (playground/build.js).
  const tryLive = demoPackages(docs).some((pkg) => pkg.domain === domain)
    ? ` <a ${POINTER} ${NEEDS_ENVIRONMENTS} href="../playground/${demoPage(domain)}">Try it live in the playground</a>`
    : '';
  const seeIt = scenarios.length || tryLive
    ? `<p style="margin:.5rem 0 0;font-size:var(--text);">${scenarios.length ? `<span ${POINTER} ${NEEDS_ENVIRONMENTS}>See it work: ${scenarios.map(({ path, title }) => `<a href="../scenarios/index.html#tour=${encodeURIComponent(path)}">${esc(title)}</a>`).join(', ')}.</span>` : ''}${tryLive}</p>`
    : '';

  const held = records(contentDir, domain, written);
  // The packages its APIs are in.
  const owners = new Set(apis.map((doc) => doc.package).filter(Boolean));

  return {
    about: descriptions || held || seeIt ? `${descriptions}${held}${seeIt}` : '',
    needs: needs(docs, domain, owners),
    adds: adds(docs, domain, owners),
    files: [...owners].map((name) => fileTree(packageFiles(docs, name, domain))).join(''),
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
  const set = setOf(docs);
  const who = (name) => (name && name === set?.package ? 'this project' : esc(name ?? 'this project'));
  // The project's blueprint.yaml, linking to its source when its repository is known.
  const link = set && sourceLink(set);
  const file = link ? `<a href="${esc(link)}" title="${esc(set.repository.path)}">blueprint.yaml</a>` : 'blueprint.yaml';

  // Each setting its packages' settings schemas name, with its type and
  // default, a setting made of others with each of them under it.
  const setting = (key, property = {}) => {
    const facts = [
      property.type,
      property.default !== undefined && `default <code>${esc(String(property.default))}</code>`,
    ].filter(Boolean);
    const children = Object.entries(property.properties ?? {}).map(([name, child]) => setting(name, child));
    return `<li><code>${esc(key)}</code>${facts.length ? ` <span style="color:${COLORS.textLight};">(${facts.join(', ')})</span>` : ''}${property.description ? `: ${esc(property.description.trim())}` : ''}${children.length ? list(children) : ''}</li>`;
  };
  // For each package that takes settings, how this project gives them, then each one.
  const settings = [...owners].map((name) => {
    const schema = manifestOf(docs, name)?.content?.settingsSchema;
    if (!schema?.properties) return '';
    const given = set?.content?.packages?.[name];
    const shown = yaml.dump({ packages: { [name]: given ?? {} } }, { lineWidth: -1 });
    return `<p style="margin:0;font-size:var(--text);">Settings, which each project using the package chooses for itself, so they're in the project's ${file}, not the package's:</p>`
      + `<pre style="margin:.4rem 0 .5rem;padding:.5rem .75rem;background:${COLORS.sandMid};border:1px solid ${COLORS.sandDark};border-radius:4px;font-size:var(--text-xs);overflow-x:auto;"><code style="background:none;border:none;padding:0;">${esc(shown)}</code></pre>`
      + list(Object.entries(schema.properties).map(([key, property]) => setting(key, property)));
  }).join('');

  const lists = [...loadRegistries(docs)]
    .filter(([, registry]) => registry.domain === domain
      && registry.files.some((file) => owners.has(file.package) && !Object.keys(file.content.entries ?? {}).length))
    .map(([, registry]) => {
      const description = registry.files.find((file) => owners.has(file.package) && file.content.description)?.content.description;
      const added = [...registry.entries.keys()].map((id) => `<code>${esc(id)}</code> from ${who(registry.addedBy.get(id))}`);
      return `<li><a href="${esc(registryPageHref(registry.type, registry.domain))}">${esc(registry.type)}</a>${description ? `: ${esc(description.trim())}` : ''}<br>Added: ${added.length ? added.join(', ') : 'nothing yet'}</li>`;
    });

  return [
    settings,
    lists.length ? `<p style="margin:0;font-size:var(--text);">Registries it leaves empty for others to fill, and what's been added:</p>${list(lists)}` : '',
  ].join('');
}

/** The set's blueprint.yaml, from the build. */
const setOf = (docs) => docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml');

/** A list, as the overview's sections show them. */
const list = (items) => `<ul style="padding-left:1.25rem;margin:.25rem 0 .75rem;font-size:var(--text);line-height:1.7;">${items.join('')}</ul>`;

/** When a generator runs, in words, by its phase (core's blueprint-schema.yaml). */
const PHASES = {
  'build:load': 'after the contracts load',
  'build:overlay': 'after the overlays are applied',
  'build:core': "after the build's own steps",
  'build:validate': 'once the build passes validation',
  release: 'when an environment is released',
};

/**
 * What a context's packages add to the build, from their blueprint.yaml: the
 * contract types they define, which are their schemas that contracts name
 * as their $schema; the validators that check those contracts; and the
 * generators that add to the build, each with when it runs. Each names its
 * file, which links to it in the package's files (fileTree).
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {string} domain - The context, as the documents name it
 * @param {Set<string>} owners - The packages its APIs are in
 * @returns {string} HTML, or empty when they add nothing
 */
function adds(docs, domain, owners) {
  const types = [], validators = [], generators = [];
  for (const name of owners) {
    const declared = manifestOf(docs, name)?.content ?? {};
    const { link } = packageFiles(docs, name, domain);
    // A command by its file, or the command itself when it names none.
    const runs = (entry) => {
      const path = commandFile(entry);
      return path ? link(path) : `<code>${esc((entry.command ?? []).join(' '))}</code>`;
    };
    for (const schema of docs.filter((doc) => doc.package === name && doc.url)) {
      if (!docs.some((doc) => doc.content?.$schema === schema.url)) continue;
      const { title, description } = schema.content ?? {};
      const path = packagePath(docs, name, schema);
      types.push(`<li>${link(path, fileNameOf(path))}${title ? ` (${esc(title)})` : ''}${description ? `: ${esc(firstSentence(description))}` : ''}</li>`);
    }
    validators.push(...(declared.validators ?? []).map((entry) => `<li>${runs(entry)}${entry.description ? `: ${esc(entry.description)}` : ''}</li>`));
    generators.push(...(declared.generators ?? []).map((entry) => `<li>${runs(entry)}, ${esc(PHASES[entry.phase] ?? entry.phase)}${entry.description ? `: ${esc(entry.description)}` : ''}</li>`));
  }
  return [
    types.length ? `<p style="margin:0;font-size:var(--text);">Contract types, each a schema that other files follow:</p>${list(types)}` : '',
    validators.length ? `<p style="margin:0;font-size:var(--text);">Validators, which run checks the schemas can't:</p>${list(validators)}` : '',
    generators.length ? `<p style="margin:0;font-size:var(--text);">Generators, which add contracts or files to the build:</p>${list(generators)}` : '',
  ].join('');
}

/** A package's blueprint.yaml, from the build, the project's own too. */
const manifestOf = (docs, name) => docs.find((doc) => doc.type === 'package' && doc.package === name);

/** A package's folder in its repository: where its blueprint.yaml is. */
const rootOf = (docs, name) => {
  const path = manifestOf(docs, name)?.repository?.path;
  return path ? posix.dirname(path) : null;
};

/** A document's path in its package's folder, or its file name when its place isn't known. */
const packagePath = (docs, name, doc) => {
  const root = rootOf(docs, name);
  const path = doc.repository?.path;
  return root && path?.startsWith(`${root}/`) ? path.slice(root.length + 1) : fileNameOf(doc.relativePath);
};

/** The file a validator or generator's command runs: its first argument that's a path to a file. */
const commandFile = (entry) => {
  const path = (entry.command ?? []).slice(1).find((arg) => !arg.startsWith('-') && /\/[^/]*\.\w+$|^[^/]+\.\w+$/.test(arg));
  return path && posix.normalize(path);
};

/** Where a file is in the overview's tree of its package's files. */
const fileAnchor = (name, path) => `file-${`${name}/${path}`.replace(/[^A-Za-z0-9_-]+/g, '-')}`;

/**
 * A package's files: its blueprint.yaml, its contracts, all of them, or for
 * the project's own, those of the context or of none, and the files its validators and
 * generators run, each by its path in the package's folder, with where it
 * is in its repository when that's known and what it is; and how to name
 * one, linking to it in the tree.
 *
 * What a contract is, core says for its type (typeDescription), and for a
 * type a package defines, the schema it follows says, in its title and
 * description. A validator or generator says what it does in its entry in
 * the package's blueprint.yaml.
 *
 * @returns {{ name: string, root: string|null, files: Map<string, { href: string|null, about: string }>, link: (path: string, text?: string) => string }}
 */
function packageFiles(docs, name, domain) {
  const manifest = manifestOf(docs, name);
  const root = rootOf(docs, name);
  const at = (path) => root && sourceLink({ repository: { url: manifest.repository.url, path: `${root}/${path}` } });
  const followed = (url) => docs.find((d) => d.url && d.url === url)?.content ?? {};
  const aboutDoc = (doc) => {
    // A schema its own contract type follows says so.
    if (doc.url && docs.some((d) => d.content?.$schema === doc.url)) return `Defines a contract type${followed(doc.url).title ? `, ${followed(doc.url).title}` : ''}, which other files follow.`;
    // Entries for another domain's registry, as the package adds them.
    if (doc.type === 'registry' && doc.domain && doc.domain !== domain) return `Adds entries to ${titleCase(doc.domain)}'s ${doc.content?.type ?? ''} registry.`;
    if (doc.type !== 'custom') return typeDescription(doc.type) ?? '';
    const schema = followed(doc.content?.$schema);
    return [schema.title, schema.description && firstSentence(schema.description)].filter(Boolean).join(': ');
  };
  const files = new Map();
  if (manifest) files.set(packagePath(docs, name, manifest), { href: manifest.repository ? sourceLink(manifest) : null, about: aboutDoc(manifest) });
  const own = manifest && manifest === setOf(docs);
  for (const doc of docs.filter((d) => d.package === name && d !== manifest && d.repository && (!own || !d.domain || d.domain === domain))) {
    files.set(packagePath(docs, name, doc), { href: sourceLink(doc), about: aboutDoc(doc) });
  }
  const declared = manifest?.content ?? {};
  for (const [kind, entries] of [['Validator', declared.validators], ['Generator', declared.generators]]) {
    for (const entry of entries ?? []) {
      const path = commandFile(entry);
      if (path) files.set(path, { href: at(path), about: entry.description ? `${kind}: ${entry.description}` : kind });
    }
  }
  const link = (path, text = path) => (files.has(path) ? `<a href="#${fileAnchor(name, path)}">${esc(text)}</a>` : esc(text));
  return { name, root, files, link };
}

/**
 * A package's files as a tree of its folders, each file linking to it in its
 * repository when that's known, under the package's name and where it is.
 */
function fileTree({ name, root, files }) {
  if (!files.size) return '';
  const tree = {};
  for (const path of [...files.keys()].sort()) {
    const parts = path.split('/');
    let node = tree;
    for (const folder of parts.slice(0, -1)) node = node[`${folder}/`] ??= {};
    node[parts.at(-1)] = path;
  }
  // A row for each folder and file, folders first, as a file list has them:
  // names indented by folder in one column, what each is in the next.
  const rows = (node, depth) => Object.entries(node)
    .sort(([a, x], [b, y]) => (typeof x === 'string') - (typeof y === 'string') || a.localeCompare(b))
    .flatMap(([label, value]) => {
      const indent = `style="padding-left:${(depth * 1.1).toFixed(1)}rem"`;
      if (typeof value !== 'string') return [`<tr><td class="ctx-file" ${indent}>${esc(label)}</td><td></td></tr>`, ...rows(value, depth + 1)];
      const { href, about } = files.get(value);
      // A long name may break after a hyphen, rather than squeeze what it is.
      const shown = esc(label).replace(/-/g, '-<wbr>');
      return [`<tr id="${fileAnchor(name, value)}"><td class="ctx-file" ${indent}>${href ? `<a href="${esc(href)}">${shown}</a>` : shown}</td><td class="ctx-about">${esc(about)}</td></tr>`];
    });
  return `<p style="margin:0 0 .25rem;font-size:var(--text);">The package <code>${esc(name)}</code>${root ? `, in ${esc(root)}` : ''}:</p><table class="ctx-tree">${rows(tree, 0).join('')}</table>`;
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
  return `<p style="margin:.5rem 0 0;font-size:var(--text);">Resources: ${names.map(link).join(', ')}.</p>`;
}
