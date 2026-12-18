/**
 * Code that uses the generated TypeScript client: by the TypeScript samples
 * generator (generators/typescript-samples.js), for each operation's
 * x-codeSamples; by the API reference, for building a search; and by the
 * annotations pages, for reading a context's annotations.
 */

/** The namespace the generated client exports a domain under, camelCased: intake-review → intakeReview. A domain has one client with all of its APIs. */
export const namespaceOf = (domain) => (domain ?? '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** The line that imports a domain's namespace from the client. */
export const clientImport = (namespace) => `import { ${namespace} } from './generated'; // where you generated the client`;

/** TypeScript to write as it is, not as a value: a variable's name. */
export class Code { constructor(code) { this.code = code; } }

/** A property's value with a comment at the end of its line. */
export class Commented { constructor(value, comment) { this.value = value; this.comment = comment; } }

/** A value as TypeScript source: names unquoted where they can be, strings in single quotes. */
export const tsValue = (value, indent = '') => {
  const inner = `${indent}  `;
  if (value instanceof Code) return value.code;
  if (Array.isArray(value)) {
    return value.length ? `[\n${value.map((v) => inner + tsValue(v, inner)).join(',\n')},\n${indent}]` : '[]';
  }
  if (value && typeof value === 'object' && !(value instanceof Commented)) {
    const entries = Object.entries(value);
    if (!entries.length) return '{}';
    const key = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : `'${k.replace(/'/g, "\\'")}'`);
    const line = ([k, v]) => {
      const [written, comment] = v instanceof Commented ? [v.value, ` // ${v.comment}`] : [v, ''];
      const pair = written instanceof Code && written.code === k ? k : `${key(k)}: ${tsValue(written, inner)}`;
      return `${inner}${pair},${comment}`;
    };
    return `{\n${entries.map(line).join('\n')}\n${indent}}`;
  }
  return typeof value === 'string' ? `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : JSON.stringify(value);
};

/** A schema's properties, through `allOf`, in a dereferenced document. */
const propertiesOf = (schema, seen = new Set()) => {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return {};
  seen.add(schema);
  return Object.assign({}, ...(schema.allOf ?? []).map((part) => propertiesOf(part, seen)), schema.properties ?? {});
};

/**
 * A search built with the client's helpers, for an operation that takes `q`:
 * a field of the listed resource with fixed values, and a date-time one, so it
 * shows two helpers combined; placeholders when the resource has neither.
 *
 * @param {object} [listed] - The schema of the list the operation returns, dereferenced
 * @returns {string} Such as q(search.eq('channel', 'online'), search.gte('createdAt', '2024-01-01'))
 */
export function searchExample(listed) {
  const item = propertiesOf(listed).items?.items;
  const fields = Object.entries(propertiesOf(item));
  const fixed = fields.find(([, schema]) => schema?.type === 'string' && Array.isArray(schema.enum) && schema.enum.length);
  const dated = fields.find(([, schema]) => schema?.type === 'string' && schema.format === 'date-time');
  const parts = [
    ...(fixed ? [`search.eq('${fixed[0]}', '${fixed[1].enum[0]}')`] : []),
    ...(dated ? [`search.gte('${dated[0]}', '2024-01-01')`] : []),
  ];
  return `q(${parts.length ? parts.join(', ') : "search.eq('<field>', '<value>')"})`;
}

/**
 * A call to one operation through the client.
 *
 * @param {object} call
 * @param {string} call.namespace - The domain's (namespaceOf)
 * @param {string} call.operationId - The client's function for it
 * @param {object} [call.path] - Each parameter's value, as tsValue writes it
 * @param {object} [call.query]
 * @param {object} [call.headers]
 * @param {string} [call.body] - The body, already TypeScript source; none without a body
 * @returns {string} The import and the call
 */
export function clientCall({ namespace, operationId, path = {}, query = {}, headers = {}, body }) {
  const args = [];
  if (Object.keys(path).length) args.push(`path: ${tsValue(path, '  ')}`);
  if (Object.keys(query).length) args.push(`query: ${tsValue(query, '  ')}`);
  if (Object.keys(headers).length) args.push(`headers: ${tsValue(headers, '  ')}`);
  if (body !== undefined) args.push(`body: ${body}`);
  return `${clientImport(namespace)}

const response = await ${namespace}.${operationId}(${args.length ? `{\n${args.map((a) => `  ${a},`).join('\n')}\n}` : ''});`;
}
