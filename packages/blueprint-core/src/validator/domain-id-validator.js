/**
 * SLA types and metrics a domain defines twice.
 *
 * A domain's SLA types are every one its SLA types files define, and its
 * metrics every one its metrics files define: a task names an SLA type by its
 * id, and the platform serves a metric by its domain and id. Two definitions
 * of one id, in one file or two, would leave which one applies to load order.
 */

/** The documents whose entries are named by id within their domain, and where the entries are. */
const LISTS = {
  'sla-types': { key: 'slaTypes', what: 'SLA type', rule: 'duplicate-sla-type' },
  metrics: { key: 'metrics', what: 'metric', rule: 'duplicate-metric' },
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
    for (const entry of doc.content[list.key] ?? []) {
      if (typeof entry?.id !== 'string') continue;
      const key = `${doc.type}\u0000${domain}\u0000${entry.id}`;
      if (!seen.has(key)) seen.set(key, { list, domain, id: entry.id, docs: [] });
      seen.get(key).docs.push(doc);
    }
  }

  const errors = new Map();
  for (const { list, domain, id, docs: defining } of seen.values()) {
    if (defining.length < 2) continue;
    const where = defining.map((doc) => doc.relativePath ?? doc.path);
    const message = `${domain} defines the ${list.what} "${id}" ${defining.length} times: ${where.join(', ')}. `
      + `Each ${list.what} id is defined once in its domain; to change one a package defines, use an overlay.`;
    for (const doc of new Set(defining)) {
      if (!errors.has(doc.path)) errors.set(doc.path, []);
      errors.get(doc.path).push({ rule: list.rule, message, path: doc.path });
    }
  }
  return errors;
}
