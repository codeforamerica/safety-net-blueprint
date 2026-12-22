/**
 * A set's settings for a package it uses, from the `packages` section of its
 * blueprint.yaml, and the files they name: each setting the package's
 * settingsSchema says is a `uri-reference` (JSON Schema's format), with a
 * relative path, which is a file beside the set's blueprint.yaml. The site
 * build copies those into the site at the same path (site.js), and the
 * playground gives them to a demo as `data:` URLs (playground/build.js).
 */

/** The set's blueprint.yaml, from the build. */
const setOf = (docs) => docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml');

/**
 * The set's settings for a package, or an empty object.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @param {string} name - The package's npm name
 * @returns {object}
 */
export const packageSettings = (docs, name) => setOf(docs)?.content?.packages?.[name] ?? {};

/** A relative path, not an address or an absolute path. */
const isRelative = (value) => typeof value === 'string' && value !== '' && !/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('/');

/**
 * The files a package's settings name, each with where it is in them.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @param {string} name - The package's npm name
 * @returns {Array<{ at: string[], path: string }>} at: the keys down to the setting; path: relative to the set's blueprint.yaml
 */
export function settingFiles(docs, name) {
  // The schema the package's blueprint.yaml names, one of its own contracts, known by its URL.
  const declared = docs.find((doc) => doc.type === 'package' && doc.package === name && doc.content?.settingsSchema)?.content.settingsSchema;
  const schema = declared && docs.find((doc) => doc.url === declared)?.content;
  if (!schema) return [];
  const found = [];
  const walk = (node, value, at) => {
    if (!node || value == null) return;
    if (node.format === 'uri-reference' && isRelative(value)) found.push({ at, path: value });
    for (const [key, child] of Object.entries(node.properties ?? {})) walk(child, value?.[key], [...at, key]);
  };
  walk(schema, packageSettings(docs, name), []);
  return found;
}

/** The set's packages that have settings. */
export const packagesWithSettings = (docs) => Object.keys(setOf(docs)?.content?.packages ?? {});
