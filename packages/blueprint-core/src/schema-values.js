/**
 * The fixed set of values a schema allows, however the contract writes it:
 * an `enum` list, or, when each value has a meaning, JSON Schema's way to
 * give it one, a `oneOf` of `const` values each with its `description`:
 *
 *     kind:
 *       description: What the entry is.
 *       oneOf:
 *         - { const: line, description: Something said or typed. }
 *         - { const: gap, description: A stretch where nothing was captured. }
 *
 * Everything in core that reads a field's values reads them here, and a
 * Doc's model lists every such schema in it (doc.js), so the packages that
 * use core read them from there.
 */

/** Keys a `oneOf` item may have and still be one value, described. */
const DESCRIBING = new Set(['const', 'title', 'description']);

/**
 * A schema's values, each with what it means when the contract says; null
 * when it allows any value of its type.
 *
 * @param {unknown} schema
 * @returns {Array<{ value: unknown, description?: string }>|null}
 */
export function valuesOf(schema) {
  if (!schema || typeof schema !== 'object') return null;
  if (Array.isArray(schema.enum)) return schema.enum.map((value) => ({ value }));
  const { oneOf } = schema;
  if (!Array.isArray(oneOf) || oneOf.length === 0) return null;
  const one = (item) => item && typeof item === 'object' && 'const' in item && Object.keys(item).every((key) => DESCRIBING.has(key));
  if (!oneOf.every(one)) return null;
  return oneOf.map((item) => ({ value: item.const, ...(item.description ? { description: String(item.description).trim() } : {}) }));
}

/**
 * Just the values, as an `enum` would list them; null when it allows any.
 *
 * @param {unknown} schema
 * @returns {unknown[]|null}
 */
export const valueList = (schema) => valuesOf(schema)?.map(({ value }) => value) ?? null;

/** A JSON pointer's segment, escaped: `a/b` → `a~1b`. */
const escape = (segment) => String(segment).replace(/~/g, '~0').replace(/\//g, '~1');

/**
 * Every schema in a document that allows a fixed set of values, by where it
 * is, the pointer a `$ref` to it uses: `#/components/schemas/Speaker`,
 * `#/$defs/RoleType`, or a field's own, `#/components/schemas/Task/properties/status`.
 *
 * @param {unknown} content - A parsed document
 * @returns {Record<string, { values: Array<{ value: unknown, description?: string }> }>}
 */
export function schemaValues(content) {
  const schemas = {};
  const walk = (node, pointer) => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${pointer}/${i}`));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const values = valuesOf(node);
    if (values) {
      schemas[pointer] = { values };
      return;
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${pointer}/${escape(key)}`);
  };
  walk(content, '#');
  return schemas;
}
