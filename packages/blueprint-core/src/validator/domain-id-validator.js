/**
 * SLA types, metrics, rulesets and registry entries a domain defines twice.
 *
 * A domain's SLA types are every one its SLA types files define, and so for
 * its metrics and rulesets: a task names an SLA type by its id, the platform
 * serves a metric by its domain and id, and a step evaluates a ruleset of its
 * domain by name. Two definitions of one, in one file or two, would leave
 * which one applies to load order. A ruleset's name is a key, so a file can't
 * define one twice; two files can.
 *
 * A registry's entries are every one its domain's files of its type define,
 * which is how a set adds to a list a package left open, so an entry id is
 * named within its domain and the registry's type.
 */

/** The documents whose entries are named within their domain: what they are, and their names. */
const LISTS = {
  'sla-types': { what: 'SLA type', rule: 'duplicate-sla-type', names: (content) => (content.slaTypes ?? []).map((entry) => entry?.id) },
  metrics: { what: 'metric', rule: 'duplicate-metric', names: (content) => (content.metrics ?? []).map((entry) => entry?.id) },
  rules: { what: 'ruleset', rule: 'duplicate-ruleset', names: (content) => Object.keys(content.rulesets ?? {}) },
  registry: {
    what: 'registry entry', rule: 'duplicate-registry-entry', names: (content) => Object.keys(content.entries ?? {}),
    within: (content) => (typeof content.type === 'string' ? content.type : null),
  },
};

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateDomainIds({ docs }) {
  // type → domain → id → each definition's document, once per definition
  const seen = new Map();
  for (const doc of docs) {
    const list = LISTS[doc.type];
    const domain = doc.content?.domain;
    if (!list || !domain) continue;
    // What, within the domain, the names are unique to: a registry's type.
    const within = list.within ? list.within(doc.content) : '';
    if (within === null) continue;
    for (const id of list.names(doc.content)) {
      if (typeof id !== 'string') continue;
      const key = `${doc.type}\u0000${domain}\u0000${within}\u0000${id}`;
      if (!seen.has(key)) seen.set(key, { list, domain, within, id, docs: [] });
      seen.get(key).docs.push(doc);
    }
  }

  const findings = [];
  for (const { list, domain, within, id, docs: defining } of seen.values()) {
    if (defining.length < 2) continue;
    const where = defining.map((doc) => doc.relativePath ?? doc.path);
    const what = within ? `${within} ${list.what}` : list.what;
    const message = `${domain} defines the ${what} "${id}" ${defining.length} times: ${where.join(', ')}. `
      + `Each ${list.what} is defined once in its ${within ? 'registry' : 'domain'}; to change one a package defines, use an overlay.`;
    for (const doc of new Set(defining)) {
      findings.push({ rule: list.rule, message, path: doc.path });
    }
  }
  return findings;
}
