/**
 * A polymorphic reference's type field that nothing gave any values accepts
 * none: `not: {}`, JSON Schema's "nothing is valid".
 *
 * A package whose records point at others' leaves the type field open, as
 * decision support leaves what a suggestion is about, and each package or set
 * that uses it appends the kinds of record theirs can name. Left open, the
 * field would take any string; an empty `enum` would say none, but JSON Schema
 * validators refuse one. Validation reports each, as an error or a warning
 * (validator/polymorphic-validator.js).
 */

import { load } from '../load.browser.js';
import { polymorphicReferences } from '../validator/polymorphic-validator.js';

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
export function closeEmptyPolymorphicTypes(docs) {
  const applied = [];
  const closed = docs.map((doc) => {
    if (doc.type !== 'openapi' || !doc.content) return doc;
    const content = structuredClone(doc.content);
    let count = 0;
    for (const { properties, typeField } of polymorphicReferences(content)) {
      const type = properties[typeField];
      // A $ref names a schema elsewhere, which says its own values.
      if (!type || typeof type !== 'object' || type.$ref || (Array.isArray(type.enum) && type.enum.length > 0)) continue;
      delete type.enum;
      type.not = {};
      count += 1;
    }
    if (count === 0) return doc;
    applied.push(`Closed ${count} polymorphic type field(s) with no values -> ${doc.relativePath ?? doc.path}`);
    return load({ ...doc, content });
  });
  return { docs: closed, warnings: [], applied };
}
