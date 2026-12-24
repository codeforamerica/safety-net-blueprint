/**
 * A contract set's registries, as its files declare them: several files of a
 * type and domain combine into one list, so each list keeps the files it's
 * from and the package each entry came from.
 */

/**
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @returns {Map<string, { domain: string, type: string, entries: Map<string, object>, addedBy: Map<string, string>, files: import('@codeforamerica/blueprint-core').Doc[] }>}
 *   By `domain/type`; addedBy is each entry's package
 */
export function loadRegistries(docs) {
  const registries = new Map();

  for (const file of docs.filter((d) => d.type === 'registry')) {
    const doc = file.content;
    if (!doc || typeof doc !== 'object') continue;

    const domain = file.domain;
    const type = doc.type;
    if (!type || !domain || typeof doc.entries !== 'object') continue;
    const key = `${domain}/${type}`;
    if (!registries.has(key)) registries.set(key, { entries: new Map(), addedBy: new Map(), files: [], domain, type });
    const registry = registries.get(key);
    registry.files.push(file);
    for (const [id, entry] of Object.entries(doc.entries ?? {})) {
      registry.entries.set(id, entry ?? {});
      registry.addedBy.set(id, file.package);
    }
  }

  return registries;
}

/** A registry's page, under the annotations explorer: `decision-support/suggestion-subjects` → `decision-support-suggestion-subjects.html`. */
export const registryPage = (key) => `${key.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.html`;

/** A domain's Registries tab, under the annotations explorer: the registries it defines (context-tabs.js). */
export const domainRegistriesPage = (domain) => `registries-${domain}.html`;
