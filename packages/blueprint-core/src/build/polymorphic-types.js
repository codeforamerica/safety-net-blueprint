/**
 * A polymorphic reference's kinds of record, from the registry its type field
 * names, and none for a type field nothing gave any.
 *
 * A package whose records point at others' leaves the kinds to whoever uses
 * it, as decision support leaves what a suggestion is about: its type field
 * names a registry (`x-enum-source: { registry: suggestion-subjects }`) that
 * it declares with no entries, and each package or set that uses it adds the
 * kinds its records can be, each saying which resource it is
 * (schemas/record-kinds-schema.yaml). The registry pass has written the type
 * field's values; this one writes the reference's discriminator mapping from
 * the same entries, so nobody writes it twice.
 *
 * A type field with no values accepts none: `not: {}`, JSON Schema's
 * "nothing is valid", since validators refuse an empty `enum`. Validation
 * reports each, as an error or a warning (validator/polymorphic-validator.js).
 */

import { valueList } from '../schema-values.js';
import { load } from '../load.browser.js';
import { readRegistries } from '../contract-readers.js';
import { polymorphicReferences } from '../validator/polymorphic-validator.js';

/** A record kind's entry as a discriminator mapping names it. */
const mapped = (entry) => (entry?.external ? 'External' : { resource: entry?.resource, domain: entry?.domain });

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
export function resolvePolymorphicTypes(docs) {
  const applied = [];
  let registries;
  const resolved = docs.map((doc) => {
    if (doc.type !== 'openapi' || !doc.content) return doc;
    const content = structuredClone(doc.content);
    let count = 0;
    for (const { properties, typeField, relationship } of polymorphicReferences(content)) {
      const type = properties[typeField];
      // A $ref names a schema elsewhere, which says its own values.
      if (!type || typeof type !== 'object' || type.$ref) continue;
      const registry = type['x-enum-source']?.registry;
      if (typeof registry === 'string' && relationship.discriminator) {
        registries ??= readRegistries(docs);
        const entries = registries[doc.domain]?.[registry] ?? {};
        const mapping = Object.fromEntries(Object.entries(entries).map(([id, entry]) => [id, mapped(entry)]));
        relationship.discriminator.mapping = { ...relationship.discriminator.mapping, ...mapping };
        count += 1;
      }
      if (!(valueList(type)?.length > 0) && !type.not) {
        delete type.enum;
        delete type.oneOf;
        type.not = {};
        count += 1;
      }
    }
    if (count === 0) return doc;
    applied.push(`Resolved ${count} polymorphic type field(s) -> ${doc.relativePath ?? doc.path}`);
    return load({ ...doc, content });
  });
  return { docs: resolved, warnings: [], applied };
}
