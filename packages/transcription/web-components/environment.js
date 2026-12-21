/**
 * What the environment the page runs against answers, as the platform's
 * environment endpoint gives it (getEnvironment): each operation it answers,
 * with the narrower request it takes, where it takes less than the contract.
 */

/**
 * The values of a request body field an operation is answered for here.
 * Null when it's answered for any the contract allows, or when there's no
 * environment to go by; an empty list when it isn't answered at all.
 *
 * @param {object|null} environment - getEnvironment's answer
 * @param {string} operationId
 * @param {string} field - A top-level field of the request body
 * @returns {unknown[]|null}
 */
export function answeredValues(environment, operationId, field) {
  if (!environment) return null;
  const operation = environment.operations?.[operationId];
  if (!operation) return [];
  const schema = operation.requestBody?.content?.['application/json']?.schema;
  if (!schema) return null;
  // One way in per anyOf branch; one that doesn't name the field takes any value of it.
  const values = new Set();
  for (const way of schema.anyOf ?? [schema]) {
    const named = [way, ...(way.allOf ?? [])].find((part) => Array.isArray(part.properties?.[field]?.enum));
    if (!named) return null;
    for (const value of named.properties[field].enum) values.add(value);
  }
  return [...values];
}
