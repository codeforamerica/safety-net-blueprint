/**
 * Polymorphic references: an id whose resource depends on a type field beside
 * it, such as a document link's subjectId with subjectType.
 *
 * The reference names its type field with x-relationship's discriminator
 * (OpenAPI's propertyName and mapping). The type field is an enum, and each
 * value names a resource in the reference's own domain — by name in
 * snake_case (application_member → ApplicationMember), the way OpenAPI's
 * discriminator takes a value as a schema name — unless the mapping names one
 * for it, as an fk does (`{ resource, domain }`), or External for something
 * outside the contracts. Then the reference can be checked when a record is
 * written, and take part in onDelete, like any other.
 *
 * Checked over the whole set, after overlays: a type field a package leaves
 * open gets its enum from the packages and the set that use it, each
 * appending the kinds of record theirs can name. One nothing added to
 * accepts no value (build/polymorphic-types.js): an error when every record
 * written needs it, and a warning when it's in something optional, such as a
 * suggestion's evidence, since a set may not use that part. Event data isn't
 * checked: an event is not a record a delete can reach.
 */

import { typeResource } from '../contract-types.js';
import { valueList } from '../schema-values.js';

/** Follow a ref within the same document. */
function local(content, schema) {
  if (typeof schema?.$ref !== 'string' || !schema.$ref.startsWith('#/')) return schema;
  return schema.$ref.slice(2).split('/').reduce((node, key) => node?.[key], content) ?? schema;
}

/** Every properties map in a document, with the schema holding it and where it is. */
function* propertyMaps(node, trail = []) {
  if (!node || typeof node !== 'object') return;
  if (node.properties && typeof node.properties === 'object' && !Array.isArray(node.properties)) {
    yield { holder: node, properties: node.properties, trail };
  }
  for (const [key, value] of Object.entries(node)) yield* propertyMaps(value, [...trail, key]);
}

/**
 * Each polymorphic reference in a document, with the type field beside it.
 *
 * @param {object} content
 * @returns {Generator<{ holder: object, properties: object, field: string, typeField: string|undefined, relationship: object, at: string }>}
 */
export function* polymorphicReferences(content) {
  for (const { holder, properties, trail } of propertyMaps(content)) {
    for (const [field, definition] of Object.entries(properties)) {
      const relationship = definition?.['x-relationship'];
      if (relationship?.resource !== 'Polymorphic') continue;
      const typeField = relationship.discriminator?.propertyName;
      yield { holder, properties, field, typeField, relationship, at: [...trail, 'properties', field].join('/') };
    }
  }
}

/**
 * The schemas every request that writes a record has, from each operation's
 * request body down: the body, each part an allOf, oneOf or anyOf composes it
 * from, and each required property, and the items of a required list that
 * can't be empty. A schema reached only through something optional, such as a
 * suggestion's evidence, isn't one.
 *
 * @param {object} content - An OpenAPI document
 * @returns {Set<object>}
 */
function alwaysWritten(content) {
  const reached = new Set();
  const visit = (schema) => {
    const node = local(content, schema);
    if (!node || typeof node !== 'object' || reached.has(node)) return;
    reached.add(node);
    for (const key of ['allOf', 'oneOf', 'anyOf']) (node[key] ?? []).forEach(visit);
    for (const name of node.required ?? []) visit(node.properties?.[name]);
    if (node.items && node.minItems >= 1) visit(node.items);
  };
  for (const item of Object.values(content.paths ?? {})) {
    for (const operation of Object.values(item ?? {})) {
      for (const media of Object.values(operation?.requestBody?.content ?? {})) visit(media?.schema);
    }
  }
  return reached;
}

/**
 * @param {{ docs: import('../../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function polymorphicReferenceErrors({ docs }) {
  // The domains each resource name is in: a name is unique only within a domain.
  const domainsOf = new Map();
  for (const doc of docs) {
    if (doc.type !== 'openapi') continue;
    for (const top of doc.model?.resources ?? []) {
      for (const resource of [top, ...top.singletons]) {
        if (!resource.name) continue;
        if (!domainsOf.has(resource.name)) domainsOf.set(resource.name, new Set());
        domainsOf.get(resource.name).add(doc.domain);
      }
    }
  }

  const findings = [];
  const report = (doc, rule, message, path) => {
    findings.push({ rule, message, path: `${doc.path}#/${path}` });
  };

  for (const doc of docs) {
    if (doc.type === 'asyncapi' || !doc.content || typeof doc.content !== 'object') continue;
    let written;
    for (const { holder, properties, field, typeField, relationship, at } of polymorphicReferences(doc.content)) {
      if (!typeField || !properties[typeField]) {
        report(doc, 'polymorphic-type-field', `${field} is Polymorphic, so it names the field beside it that says its type: x-relationship.discriminator.propertyName${typeField ? ` (${typeField} isn't one)` : ''}.`, at);
        continue;
      }
      const values = valueList(local(doc.content, properties[typeField]));
      if (!Array.isArray(values) || values.length === 0) {
        written ??= alwaysWritten(doc.content);
        const required = written.has(holder) && (holder.required ?? []).includes(typeField);
        const how = `A package that uses this one, or the set, adds the kinds of record it can name by appending to ${typeField}'s enum with an overlay, mapping each in ${field}'s x-relationship.discriminator.mapping to a resource, as { resource, domain }, or to External.`;
        findings.push({
          rule: 'polymorphic-type-no-values',
          message: required
            ? `${typeField}, the type of ${field}, has no values, so no record that needs it can be written. ${how}`
            : `${typeField}, the type of ${field}, has no values, so ${field} can't be given until something adds some. ${how}`,
          path: `${doc.path}#/${at}`,
          ...(required ? {} : { severity: 'warning' }),
        });
        continue;
      }
      const mapping = relationship.discriminator.mapping ?? {};
      for (const value of values.filter((v) => v !== null)) {
        if (mapping[value] === 'External') continue;
        const named = typeResource(relationship, value, doc.domain);
        if (!named) {
          report(doc, 'polymorphic-mapping', `discriminator.mapping for "${value}" must be a resource, as { resource, domain }, or External.`, at);
        } else if (!domainsOf.get(named.resource)?.has(named.domain)) {
          const elsewhere = [...(domainsOf.get(named.resource) ?? [])].sort();
          const fix = elsewhere.length
            ? `${named.resource} is in ${elsewhere.join(', ')}: map it in discriminator.mapping as { resource: ${named.resource}, domain: ${elsewhere[0]} }`
            : 'Map it in discriminator.mapping to a resource, as { resource, domain }';
          report(doc, 'polymorphic-type-names-nothing', `${typeField} value "${value}" names no resource ${named.resource} in domain "${named.domain}". ${fix}, or to External for something outside the contracts.`, at);
        }
      }
    }
  }
  return findings;
}
