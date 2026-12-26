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
