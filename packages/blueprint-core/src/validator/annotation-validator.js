/**
 * Check that annotation keys point at things that exist.
 *
 * An annotation file attaches documentation and metadata to contract elements
 * by key — a schema field path or an enum field's value, an operation, a state
 * machine's state, a registry entry, an event, a fact. None of those
 * keys are checked by the annotation schema itself, so a typo or a renamed
 * field leaves an annotation attached to nothing: it silently stops appearing
 * in the explorer and in generated documentation, with no error anywhere.
 *
 * Every key kind is checked against the artifact that defines it.
 */

import { pointer } from './pointer.js';
import { resolveSchemaRefs, resolveRef, collectTopLevelProperties, getPropertyAtPath } from '../json-schema/index.js';
import { citedRegistryDomain } from '../contract-types.js';
import { domainsWithRuleset } from '../indexes.js';
import { valueList } from '../schema-values.js';

/**
 * @param {import('../../types.js').Doc} doc - An annotations document
 * @param {object} context
 * @param {Map<string, Array<{ spec: object, filePath: string, relativePath: string|null }>>} context.specsByDomain
 * @param {Map<string, *>} context.byRelativePath - The set, for following cross-file $refs
 * @param {Set<string>} context.actions - "<object>.<action>" keys from state machines
 * @param {Set<string>} context.states - "<object>.<state>" keys from state machines
 * @param {Set<string>} context.channels - Every AsyncAPI channel
 * @param {Map<string, { domain: string, ruleset: string, facts: Set<string> }>} context.graphs - Facts per ruleset, by `domain/ruleset`
 * @param {Map<string, Set<string>>} context.registryEntryIds - Entry IDs per registry type
 * @returns {{ rule: string, message: string, path: string }[]}
 */
export function validateAnnotations(doc, context) {
  const domain = doc.content?.domain ?? null;

  return [
    ...checkKeys(doc.content?.schema, (key) => schemaPathError(key, context.specsByDomain, domain, context.byRelativePath), 'schema'),
    ...checkKeys(doc.content?.operations, (key) =>
      context.actions.has(key) ? null : `Operation "${key}" matches no state machine action.`, 'operations'),
    ...checkKeys(doc.content?.['state-machine'], (key) =>
      context.states.has(key) ? null : `State "${key}" matches no state machine's state.`, 'state-machine'),
    ...checkKeys(doc.content?.registry, (key) => registryEntryError(key, doc, context.registryEntryIds), 'registry'),
    ...checkKeys(doc.content?.events, (key) =>
      context.channels.has(key) ? null : `Event "${key}" is not a channel in any AsyncAPI document.`, 'events'),
    ...checkKeys(doc.content?.facts, (key) => factError(key, context.graphs, domain), 'facts'),
    ...citationErrors(doc, context.registryEntryIds),
  ];
}

/**
 * @param {object} section - One annotation section, keyed by target
 * @param {(key: string) => string|null} check
 * @param {string} sectionName
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function checkKeys(section, check, sectionName) {
  const errors = [];

  for (const key of Object.keys(section ?? {})) {
    const message = check(key);
    if (message) {
      errors.push({ rule: `unknown-annotation-${sectionName}-key`, message, path: pointer(sectionName, key) });
    }
  }

  return errors;
}

/**
 * Why a `schema:` key does not resolve, or null when it does.
 *
 * The key is `resource.field.subfield`, with `[]` marking array traversal.
 * The resource is matched case-insensitively against schema names, trying the
 * generated Request and Response suffixes as well, and preferring the
 * annotation's own domain before falling back to any.
 *
 * @param {string} key
 * @param {Map<string, Array<{ spec: object, filePath: string }>>} specsByDomain - Each domain's APIs
 * @param {string|null} domain
 * @param {Map<string, *>} [byRelativePath] - The set, for following cross-file $refs
 * @returns {string|null}
 */
function schemaPathError(key, specsByDomain, domain, byRelativePath = null) {
  if (!key) return 'Empty annotation key.';
  if (specsByDomain.size === 0) return null;

  const dot = key.indexOf('.');
  const resource = dot === -1 ? key : key.slice(0, dot);
  const fieldPath = dot === -1 ? null : key.slice(dot + 1);

  const base = resource.charAt(0).toUpperCase() + resource.slice(1);
  const candidates = [base, `${base}Response`, `${base}Request`];

  const found = findSchema(specsByDomain, candidates, domain);
  if (!found) return `Schema "${base}" is not declared in any OpenAPI document.`;
  if (!fieldPath) return null; // annotating the resource itself

  const { spec, relativePath, schemaName } = found;
  const schema = resolveSchemaRefs(spec.components.schemas[schemaName], { spec, byRelativePath, fromPath: relativePath });

  if (getPropertyAtPath(spec, schema, fieldPath)) return null;
  if (isEnumValue(spec, schema, fieldPath)) return null;

  return walkPath(spec, relativePath, byRelativePath, schema, fieldPath)
    ? null
    : `Path "${key}" does not exist on schema "${base}".`;
}

/**
 * Whether a field path ends in one of the values of the enum field before it,
 * as in `transcriptEntry.speaker.staff`.
 *
 * @param {object} spec
 * @param {object} schema - The resource's schema
 * @param {string} fieldPath - The key after the resource
 * @returns {boolean}
 */
function isEnumValue(spec, schema, fieldPath) {
  const dot = fieldPath.lastIndexOf('.');
  if (dot === -1) return false;
  const field = getPropertyAtPath(spec, schema, fieldPath.slice(0, dot));
  const resolved = field?.$ref ? resolveRef(spec, field.$ref) : field;
  return valueList(resolved)?.includes(fieldPath.slice(dot + 1)) ?? false;
}

/**
 * Why a `registry:` key does not resolve, or null when it does.
 *
 * Keys are `{registryType}.{entryId}`. The registry is the document's own
 * domain's, unless its `registryDomains` lists the type under another.
 *
 * @param {string} key
 * @param {import('../../types.js').Doc} doc
 * @param {Map<string, Set<string>>} registryEntryIds - By `domain/type`
 * @returns {string|null}
 */
function registryEntryError(key, doc, registryEntryIds) {
  const dot = key.indexOf('.');
  if (dot === -1) return `Registry key "${key}" must be {registryType}.{entryId}.`;
  const type = key.slice(0, dot);
  const id = key.slice(dot + 1);
  const domain = citedRegistryDomain(doc.content, type, doc.domain ?? doc.content?.domain ?? null);
  const ids = registryEntryIds.get(`${domain}/${type}`);
  if (!ids) return `${domain} has no ${type} registry.`;
  return ids.has(id) ? null : `"${id}" is not an entry in ${domain}'s ${type} registry.`;
}

/**
 * @param {Map<string, Array<{ spec: object, filePath: string }>>} specsByDomain - Each domain's APIs
 * @param {string[]} candidates
 * @param {string|null} domain
 * @returns {{ spec: object, filePath: string, schemaName: string }|null}
 */
function findSchema(specsByDomain, candidates, domain) {
  const search = (entry) => {
    const name = candidates.find((c) => entry.spec?.components?.schemas?.[c]);
    return name ? { ...entry, schemaName: name } : null;
  };

  // The annotation's own domain's APIs first, then any domain's.
  for (const entry of domain ? specsByDomain.get(domain) ?? [] : []) {
    const hit = search(entry);
    if (hit) return hit;
  }

  for (const entry of [...specsByDomain.values()].flat()) {
    const hit = search(entry);
    if (hit) return hit;
  }

  return null;
}

/**
 * Walk a dotted path segment by segment, following sub-resources.
 *
 * Direct navigation misses keys like `ticket.resolution.summary`,
 * where `resolution` is a sub-resource at its own endpoint rather than a
 * property of Ticket. Each segment is tried as a property, then inside
 * array items, then as a sub-resource.
 *
 * @param {object} spec
 * @param {string|null} relativePath - Path of the document holding the schema
 * @param {Map<string, *>|null} byRelativePath - The set, for cross-file $refs
 * @param {object} schema
 * @param {string} fieldPath
 * @returns {boolean}
 */
function walkPath(spec, relativePath, byRelativePath, schema, fieldPath) {
  const subResources = buildSubResourceMap(spec, relativePath, byRelativePath);
  let current = schema;

  for (const segment of fieldPath.replace(/\[\]/g, '').split('.').filter(Boolean)) {
    const properties = collectTopLevelProperties(spec, current);
    if (properties.has(segment)) {
      current = properties.get(segment);
      continue;
    }

    if (current.items) {
      const items = current.items.$ref ? resolveRef(spec, current.items.$ref) ?? current.items : current.items;
      const itemProperties = collectTopLevelProperties(spec, items);
      if (itemProperties.has(segment)) {
        current = itemProperties.get(segment);
        continue;
      }
    }

    if (subResources.has(segment)) {
      current = subResources.get(segment);
      continue;
    }

    return false;
  }

  return true;
}

/**
 * Sub-resource schemas by the camelCase name an annotation would use.
 *
 * A nested endpoint such as `/tickets/{id}/comments/{commentId}`
 * registers under both `taxFilers` and `taxFiler`; the item schema wins over
 * a collection's list schema.
 *
 * @param {object} spec
 * @param {string|null} relativePath - Path of the document holding the schema
 * @param {Map<string, *>|null} byRelativePath - The set, for cross-file $refs
 * @returns {Map<string, object>}
 */
function buildSubResourceMap(spec, relativePath, byRelativePath) {
  const map = new Map();
  const schemas = spec?.components?.schemas ?? {};

  const schemaFor = (ref) => {
    const name = typeof ref === 'string' ? ref.match(/^#\/components\/schemas\/(.+)$/)?.[1] : null;
    const raw = name ? schemas[name] : null;
    return raw ? resolveSchemaRefs(raw, { spec, byRelativePath, fromPath: relativePath }) : null;
  };

  const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

  for (const [path, pathItem] of Object.entries(spec?.paths ?? {})) {
    const segments = path.split('/').filter(Boolean);
    if (!segments.slice(0, -1).some((s) => s.startsWith('{'))) continue; // not nested

    const last = segments.at(-1);
    const schema = schemaFor(pathItem.get?.responses?.['200']?.content?.['application/json']?.schema?.$ref);
    if (!schema) continue;

    if (!last.startsWith('{')) {
      // Singleton or collection without a detail endpoint; an item schema
      // registered earlier is more specific, so it is not overwritten.
      const key = camel(last);
      if (!map.has(key)) map.set(key, schema);
      continue;
    }

    const collection = segments.at(-2);
    if (!collection || collection.startsWith('{')) continue;

    const plural = camel(collection);
    const singular = plural.replace(/s$/, '');
    map.set(plural, schema);
    if (singular !== plural && !map.has(singular)) map.set(singular, schema);
  }

  return map;
}

/**
 * Why a `facts:` key does not resolve, or null when it does.
 *
 * Keys are `{ruleset}.{factName}`. The ruleset must be the annotating
 * domain's, and declare the fact.
 *
 * @param {string} key
 * @param {Map<string, { domain: string, ruleset: string, facts: Set<string> }>} graphs - By `domain/ruleset`
 * @param {string|null} domain
 * @returns {string|null}
 */
function factError(key, graphs, domain) {
  if (graphs.size === 0) return null; // no compiled graphs to check against

  const dot = key.indexOf('.');
  if (dot === -1) return `Fact key "${key}" must be {ruleset}.{factName}.`;

  const ruleset = key.slice(0, dot);
  const factName = key.slice(dot + 1);

  // A ruleset's name is a name in its domain, and annotations annotate their
  // own domain's rulesets.
  const graph = graphs.get(`${domain}/${ruleset}`);
  if (!graph) {
    const elsewhere = domainsWithRuleset(graphs, ruleset);
    return elsewhere.length > 0
      ? `Ruleset "${ruleset}" belongs to ${elsewhere.join(' and ')}, but is annotated in "${domain}".`
      : `Ruleset "${ruleset}" is not in any compiled graph.`;
  }

  return graph.facts.has(factName) ? null : `Fact "${factName}" is not declared by ruleset "${ruleset}".`;
}

/**
 * Registry references that name no entry.
 *
 * An annotation cites entries by ID using the registry type as the field name,
 * so `policies: [resolution_notice]` must resolve in a policies registry.
 * A registry is a domain's list: the one cited is the document's own domain's,
 * unless its `registryDomains` lists the type under another domain. A field
 * naming another domain's registry type that the document doesn't list is
 * refused, naming that domain, rather than read as a field of its own.
 *
 * @param {import('../../types.js').Doc} doc
 * @param {Map<string, Set<string>>} registryEntryIds - By `domain/type`
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function citationErrors(doc, registryEntryIds) {
  const errors = [];
  const own = doc.domain ?? doc.content?.domain ?? null;
  const domainsOf = new Map();
  for (const key of registryEntryIds.keys()) {
    const at = key.indexOf('/');
    const type = key.slice(at + 1);
    if (!domainsOf.has(type)) domainsOf.set(type, []);
    domainsOf.get(type).push(key.slice(0, at));
  }

  const listedUnder = new Map();
  for (const [from, types] of Object.entries(doc.content?.registryDomains ?? {})) {
    for (const type of Array.isArray(types) ? types : []) {
      if (listedUnder.has(type)) {
        errors.push({
          rule: 'registry-domains',
          message: `registryDomains lists "${type}" under both ${listedUnder.get(type)} and ${from}. A type is cited from one domain.`,
          path: pointer('registryDomains', from, types.indexOf(type)),
        });
      } else if (!registryEntryIds.has(`${from}/${type}`)) {
        errors.push({
          rule: 'registry-domains',
          message: `registryDomains lists "${type}" under ${from}, but ${from} has no ${type} registry.`,
          path: pointer('registryDomains', from, types.indexOf(type)),
        });
      }
      listedUnder.set(type, from);
    }
  }

  for (const section of ['schema', 'operations', 'state-machine', 'registry', 'events', 'facts']) {
    for (const [key, annotation] of Object.entries(doc.content?.[section] ?? {})) {
      for (const [field, value] of Object.entries(annotation ?? {})) {
        if (!Array.isArray(value)) continue;
        const domain = citedRegistryDomain(doc.content, field, own);
        const ids = registryEntryIds.get(`${domain}/${field}`);
        if (!ids) {
          const elsewhere = domainsOf.get(field);
          if (elsewhere && !listedUnder.has(field)) {
            errors.push({
              rule: 'unknown-registry-citation',
              message: `${field}: ${domain} has no ${field} registry; ${elsewhere.join(' and ')} ${elsewhere.length > 1 ? 'have' : 'has'} one. Cite it with registryDomains: { ${elsewhere[0]}: [${field}] }.`,
              path: pointer(section, key, field),
            });
          }
          continue;
        }

        for (const id of value) {
          if (ids.has(id)) continue;
          errors.push({
            rule: 'unknown-registry-citation',
            message: `${field}: "${id}" is not an entry in ${domain}'s ${field} registry.`,
            path: pointer(section, key, field, value.indexOf(id)),
          });
        }
      }
    }
  }

  return errors;
}
