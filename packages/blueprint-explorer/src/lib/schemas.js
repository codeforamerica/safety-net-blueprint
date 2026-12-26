/**
 * Reading a schema's shape: its properties through `allOf`, and the record a
 * list holds. A list, by the resources conventions, is an object whose
 * `items` property is an array of the records.
 */

/** A schema's properties, through `allOf`. A part that's a `$ref` adds none: pass a dereferenced schema to see those too. */
export const propertiesOf = (schema, seen = new Set()) => {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return {};
  seen.add(schema);
  return Object.assign({}, ...(schema.allOf ?? []).map((part) => propertiesOf(part, seen)), schema.properties ?? {});
};

/** The schema of the records a list holds, as written there (a `$ref` stays one); null when the schema isn't a list. */
export const listItemOf = (schema) => {
  const items = propertiesOf(schema).items;
  return items?.type === 'array' && items.items ? items.items : null;
};

/**
 * The order fields are listed in, as by `sort`: `id` first, then the rest
 * alphabetically, ignoring case.
 *
 * @param {string} a - A field's name
 * @param {string} b
 */
export const byFieldName = (a, b) => (a === 'id' ? 0 : 1) - (b === 'id' ? 0 : 1)
  || a.localeCompare(b, 'en', { sensitivity: 'base' }) || a.localeCompare(b);

/**
 * The order of fields given by their paths, such as `session.links.profile`:
 * each level by `byFieldName`, a field before the ones inside it.
 */
export const byFieldPath = (a, b) => {
  const [as, bs] = [a, b].map((path) => path.split('.').map((part) => part.replace(/\[\]$/, '')));
  for (let i = 0; i < Math.min(as.length, bs.length); i++) {
    if (as[i] !== bs[i]) return byFieldName(as[i], bs[i]);
  }
  return as.length - bs.length;
};
