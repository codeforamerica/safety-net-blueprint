/**
 * What a context's overview says about it for whoever packages contracts:
 * what it needs from whoever uses it, what its packages add to the build, and
 * its package's files, which the rest link to. A context is a domain, the
 * `x-domain` its documents declare.
 */

import { COLORS } from '../lib/theme.js';
import { esc, firstSentence, registryPageHref, sentenceCase, titleCase } from '../lib/html.js';
import yaml from 'js-yaml';
import { join, posix } from 'node:path';
import { fileNameOf, sourceLink } from '../lib/paths.js';
import { loadRegistries } from '../lib/registries.js';
import { allHidden } from '../lib/api-pages.js';
import { hiddenResources } from '../lib/config.js';

/** A path or URL's file name. */

/** How a package's details look: its files as a tree, each with what it is. */
export const PACKAGE_DETAILS_STYLE = `
  .ctx-tree { border-collapse:collapse; margin:0 0 .75rem; width:auto; }
  .ctx-tree td { padding:2px 0; border:none; vertical-align:top; line-height:1.6; }
  .ctx-tree .ctx-file { font-family:var(--font-mono); font-size:var(--code-sm); padding-right:2rem; }
  .ctx-tree .ctx-about { font-size:var(--text-sm); color:${COLORS.textLight}; min-width:18rem; }
  .ctx-tree tr:hover td { background:none; }
  .ctx-tree tr:target td { background:${COLORS.lightYellow}; }
`;

/** Each part of a package's details, by its heading, in this order. */
const DETAILS = [
  ['settings', 'Settings'],
  ['lists', 'Lists your project adds to'],
  ['schemas', 'Schemas it adds'],
  ['validators', 'Extra checks it runs'],
  ['generators', 'Files it generates'],
  ['files', 'Files'],
];

/**
 * A domain's package details, for whoever packages and runs it: the settings
 * a project gives it, the lists it leaves for a project to fill, what it adds
 * to the build, and its files, each under a heading. They're a page of their
 * own under the domain's Administer docs (package-docs.js).
 *
 * @returns {string} HTML, empty when there's nothing to say
 */
export function packageDetails({ docs, config = {}, domain, root = '../' }) {
  const parts = contextAbout({ docs, config, domain, root });
  return DETAILS.filter(([key]) => parts[key]).map(([key, heading]) => `<h2>${heading}</h2>${parts[key]}`).join('\n');
}

/**
 * @param {object} opts
 * @param {import('@codeforamerica/blueprint-core').Doc[]} opts.docs - The build
 * @param {object} [opts.config] - The site's settings, which may hide resources (domains.NAME.resources)
 * @param {string} opts.domain - As the documents name it, such as `decision-support`
 * @returns {{ settings: string, lists: string, schemas: string, validators: string, generators: string, files: string }}
 *   HTML for each part of its package details; empty when it has none
 */
export function contextAbout({ docs, config = {}, domain, root = '../' }) {
  // Its APIs, but one whose resources the settings all hide.
  const hidden = hiddenResources(config);
  const apis = docs.filter((doc) => doc.type === 'openapi' && (doc.content?.info?.['x-domain'] ?? doc.domain) === domain && !allHidden(doc, hidden));

  // The packages its APIs are in.
  const owners = new Set(apis.map((doc) => doc.package).filter(Boolean));

  return {
    ...needs(docs, domain, owners, root),
    ...adds(docs, domain, owners),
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
 * @returns {{ settings: string, lists: string }} HTML for each, empty when it has none
 */
function needs(docs, domain, owners, root) {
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
    return `<p style="margin:0;font-size:var(--text);">Each project using the package sets these in its own ${file}:</p>`
      + `<pre style="margin:.4rem 0 .5rem;padding:.5rem .75rem;background:${COLORS.sandMid};border:1px solid ${COLORS.sandDark};border-radius:4px;font-size:var(--text-xs);overflow-x:auto;"><code style="background:none;border:none;padding:0;">${esc(shown)}</code></pre>`
      + list(Object.entries(schema.properties).map(([key, property]) => setting(key, property)));
  }).join('');

  const lists = [...loadRegistries(docs)]
    .filter(([, registry]) => registry.domain === domain
      && registry.files.some((file) => owners.has(file.package) && !Object.keys(file.content.entries ?? {}).length))
    .map(([, registry]) => {
      const description = registry.files.find((file) => owners.has(file.package) && file.content.description)?.content.description;
      const added = [...registry.entries.keys()].map((id) => `<code>${esc(id)}</code> from ${who(registry.addedBy.get(id))}`);
      return `<li><a href="${esc(registryPageHref(registry.type, registry.domain, `${root}api-reference`))}">${esc(registry.type)}</a>${description ? `: ${esc(description.trim())}` : ''}<br>${added.length ? `Added: ${added.join(', ')}` : 'No entries yet'}</li>`;
    });

  return {
    settings,
    lists: lists.length ? `<p style="margin:0;font-size:var(--text);">The package leaves these lists empty, and a project adds its own entries. Each says what's been added so far:</p>${list(lists)}` : '',
  };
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
 * @returns {{ schemas: string, validators: string, generators: string }} HTML for each, empty when they add none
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
  return {
    schemas: types.length ? `<p style="margin:0;font-size:var(--text);">Each defines the format of the files that point to it in their <code>$schema</code> line:</p>${list(types)}` : '',
    validators: validators.length ? `<p style="margin:0;font-size:var(--text);">Each runs when you build your project, to check rules a schema can't express:</p>${list(validators)}` : '',
    generators: generators.length ? `<p style="margin:0;font-size:var(--text);">Each adds contracts or files to the build:</p>${list(generators)}` : '',
  };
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

/** The standards' own names, which sentence case would spell wrong. */
const PROPER_NAMES = { openapi: 'OpenAPI', asyncapi: 'AsyncAPI', arazzo: 'Arazzo', 'sla-types': 'SLA types' };

/** A contract's kind, from its type: state-machine → State machine, openapi → OpenAPI. */
const kindOf = (type) => PROPER_NAMES[type] ?? sentenceCase(type);

/** Where a file is in the overview's tree of its package's files. */
const fileAnchor = (name, path) => `file-${`${name}/${path}`.replace(/[^A-Za-z0-9_-]+/g, '-')}`;

/**
 * A package's files: its blueprint.yaml, its contracts, all of them, or for
 * the project's own, those of the context or of none, and the files its validators and
 * generators run, each by its path in the package's folder, with where it
 * is in its repository when that's known and what it is; and how to name
 * one, linking to it in the tree.
 *
 * What a contract is, its type says, in words, and for a type a package
 * defines, the schema it follows says, in its title and description. A validator or generator says what it does in its entry in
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
    if (doc.type !== 'custom') return kindOf(doc.type);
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
