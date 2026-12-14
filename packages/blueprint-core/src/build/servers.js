/**
 * Give every API the address its environment sets.
 *
 * Where an API is deployed differs by environment, so a contract doesn't say.
 * The build gives each OpenAPI document one server, a `${VAR}` named for it,
 * and each environment's env file sets the value, which release fills in.
 * The variable is named for the API's context, upper-cased with dashes as
 * underscores and `_URL` after, as Kubernetes names a service's variables
 * after the service: every document of intake's own API is at `${INTAKE_URL}`,
 * whatever its file is named. An adapter's operations are answered by a
 * service of their own, so they're at their API's adapter address: the
 * domain's, `${ELIGIBILITY_ADAPTER_URL}`, or for an API declared within it,
 * the domain's and the API's, `${COMMUNICATION_TRANSCRIPTION_SESSIONS_ADAPTER_URL}`.
 *
 * A document that declares servers of its own has them replaced, with a
 * warning, so an address never reaches a release the environment didn't set.
 */

import { extractDomain, extractApi, isAdapter } from '../contract-types.js';
import { load } from '../load.browser.js';

/**
 * The variable a document's address is in: its domain's, `INTAKE_URL`, for
 * the domain's APIs share its address. An adapter's operations are
 * answered by a service of their own, so they share their API's adapter
 * address: `ELIGIBILITY_ADAPTER_URL`, or `COMMUNICATION_TRANSCRIPTION_SESSIONS_ADAPTER_URL`
 * for an API declared within its domain.
 *
 * @param {import('../../types.js').Doc} doc - An OpenAPI document
 * @returns {string|null} Null for a document with no context
 */
export function addressVariableOf(doc) {
  const domain = doc.domain ?? extractDomain(doc.content);
  if (!domain) return null;
  const declared = extractApi(doc.content);
  const name = isAdapter(doc.type, doc.content) ? `${domain}${declared ? `-${declared}` : ''}-adapter` : domain;
  return `${name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_URL`;
}

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
export function addServers(docs) {
  const warnings = [];
  const applied = [];
  const result = docs.map((doc) => {
    if (doc.type !== 'openapi') return doc;
    const variable = addressVariableOf(doc);
    if (!variable) return doc;
    const servers = [{ url: `\${${variable}}` }];
    const own = doc.content?.servers;
    if (Array.isArray(own) && own.length === 1 && own[0]?.url === servers[0].url && Object.keys(own[0]).length === 1) return doc;
    const where = doc.relativePath ?? doc.path;
    if (Array.isArray(own) && own.length) {
      warnings.push(`${where} declares servers; the build replaces them with \${${variable}}, which each environment's env file sets.`);
    }
    applied.push(`Server \${${variable}} -> ${where}`);
    return load({ ...doc, content: withServers(doc.content, servers) });
  });
  return { docs: result, warnings, applied };
}

/** The content with its servers replaced, where OpenAPI puts them: after `info`. */
function withServers(content, servers) {
  const { servers: _own, ...rest } = content;
  const out = {};
  for (const [key, value] of Object.entries(rest)) {
    out[key] = value;
    if (key === 'info') out.servers = servers;
  }
  if (!('servers' in out)) out.servers = servers;
  return out;
}
