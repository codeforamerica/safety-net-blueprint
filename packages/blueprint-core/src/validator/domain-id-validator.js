/**
 * SLA types, metrics and rulesets a domain defines twice.
 *
 * A domain's SLA types are every one its SLA types files define, and so for
 * its metrics and rulesets: a task names an SLA type by its id, the platform
 * serves a metric by its domain and id, and a step evaluates a ruleset of its
 * domain by name. Two definitions of one, in one file or two, would leave
 * which one applies to load order. A ruleset's name is a key, so a file can't
 * define one twice; two files can.
 */

/** The documents whose entries are named within their domain: what they are, and their names. */
const LISTS = {
  'sla-types': { what: 'SLA type', rule: 'duplicate-sla-type', names: (content) => (content.slaTypes ?? []).map((entry) => entry?.id) },
  metrics: { what: 'metric', rule: 'duplicate-metric', names: (content) => (content.metrics ?? []).map((entry) => entry?.id) },
  rules: { what: 'ruleset', rule: 'duplicate-ruleset', names: (content) => Object.keys(content.rulesets ?? {}) },
};

/**
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, object[]>} Errors, keyed by the path of the document each belongs to
 */
export function duplicateDomainIds(docs) {
  // type → domain → id → each definition's document, once per definition
  const seen = new Map();
  for (const doc of docs) {
    const list = LISTS[doc.type];
    const domain = doc.content?.domain;
    if (!list || !domain) continue;
    for (const id of list.names(doc.content)) {
      if (typeof id !== 'string') continue;
      const key = `${doc.type}\u0000${domain}\u0000${id}`;
      if (!seen.has(key)) seen.set(key, { list, domain, id, docs: [] });
      seen.get(key).docs.push(doc);
    }
  }

  const errors = new Map();
  for (const { list, domain, id, docs: defining } of seen.values()) {
    if (defining.length < 2) continue;
    const where = defining.map((doc) => doc.relativePath ?? doc.path);
    const message = `${domain} defines the ${list.what} "${id}" ${defining.length} times: ${where.join(', ')}. `
      + `Each ${list.what} is defined once in its domain; to change one a package defines, use an overlay.`;
    for (const doc of new Set(defining)) {
      if (!errors.has(doc.path)) errors.set(doc.path, []);
      errors.get(doc.path).push({ rule: list.rule, message, path: doc.path });
    }
  }
  return errors;
}
