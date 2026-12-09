import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import yaml from 'js-yaml';

/**
 * Load and merge annotation files for a domain.
 *
 * Accepts either a directory path (legacy) or a fileMap returned by contractFileMap.
 * When a fileMap is provided, annotation files are identified by their `domain` field
 * rather than by filename, so directory structure does not matter.
 *
 * @param {string} domain - Domain name (e.g. 'intake')
 * @param {string|Map} dirOrFileMap - Directory path or fileMap from contractFileMap
 * @returns {{ schema: Record<string, object>, operations: Record<string, object>, events: Record<string, object>, facts: Record<string, object> }}
 */
/**
 * The annotation fields a domain's annotations cite registry entries in, each
 * with the domain whose registry it is. A registry is a domain's list: a
 * field is the domain's own registry of that type, or the one its
 * annotations' `registryDomains` lists it under. Fields not here hold
 * free-form text (e.g. interviewQuestions, reason).
 *
 * @param {string} domain - The annotations' domain
 * @param {Map} fileMap - fileMap returned by contractFileMap
 * @returns {Map<string, string>} Field (registry type) to the registry's domain
 */
export function citedRegistries(domain, fileMap) {
  const declared = new Set();
  const listed = new Map();
  for (const { content, type } of fileMap.values()) {
    if (type === 'registry' && content?.type && content.domain) declared.add(`${content.domain}/${content.type}`);
    if (type === 'annotations' && content?.domain === domain) {
      for (const [from, types] of Object.entries(content.registryDomains ?? {})) {
        for (const field of Array.isArray(types) ? types : []) listed.set(field, from);
      }
    }
  }
  const cited = new Map();
  for (const key of declared) {
    const [from, field] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)];
    if (from === domain && !listed.has(field)) cited.set(field, from);
  }
  for (const [field, from] of listed) if (declared.has(`${from}/${field}`)) cited.set(field, from);
  return cited;
}

/**
 * Load and merge annotation files for a domain.
 *
 * Accepts either a directory path (legacy) or a fileMap returned by contractFileMap.
 * When a fileMap is provided, annotation files are identified by their `domain` field
 * rather than by filename, so directory structure does not matter.
 *
 * When a fileMap is provided, the result also includes `registries` — the
 * annotation fields backed by a registry, each with the domain whose registry
 * it is (citedRegistries).
 *
 * @param {string} domain - Domain name (e.g. 'intake')
 * @param {string|Map} dirOrFileMap - Directory path or fileMap from contractFileMap
 * @returns {{ schema, operations, events, facts, registries: Map<string, string> }}
 */
export function loadAnnotations(domain, dirOrFileMap) {
  const merged = { schema: {}, operations: {}, events: {}, facts: {}, registries: new Map() };

  let contents = [];
  if (dirOrFileMap instanceof Map) {
    merged.registries = citedRegistries(domain, dirOrFileMap);
    for (const { content, type } of dirOrFileMap.values()) {
      if (type === 'annotations' && content?.domain === domain) {
        contents.push(content);
      }
    }
  } else {
    const files = readdirSync(dirOrFileMap)
      .filter(f => f.startsWith(`${domain}-annotations`) && f.endsWith('.yaml'))
      .sort();
    for (const file of files) {
      contents.push(yaml.load(readFileSync(join(dirOrFileMap, file), 'utf8'), { schema: yaml.CORE_SCHEMA }));
    }
  }

  // Deep-merge per entry key so that structured annotations (programs, policies)
  // and docs annotations (reason, modeling) for the same path are combined, not overwritten.
  for (const data of contents) {
    for (const [key, val] of Object.entries(data.schema || {}))
      merged.schema[key] = { ...(merged.schema[key] ?? {}), ...val };
    for (const [key, val] of Object.entries(data.operations || {}))
      merged.operations[key] = { ...(merged.operations[key] ?? {}), ...val };
    for (const [key, val] of Object.entries(data.events || {}))
      merged.events[key] = { ...(merged.events[key] ?? {}), ...val };
    for (const [key, val] of Object.entries(data.facts || {}))
      merged.facts[key] = { ...(merged.facts[key] ?? {}), ...val };
  }
  return merged;
}
