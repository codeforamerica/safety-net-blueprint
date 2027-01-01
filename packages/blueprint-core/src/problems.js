/**
 * The problems an error can be, as the contracts define them: each code the
 * error schema (components/responses.yaml) lists, with its Problem Details
 * `type`, its `title` and what it means, and the statuses the set's responses
 * carry it with. Read out by `extract(docs, 'problems')`, for whatever writes
 * an error or documents one.
 *
 * A problem's `type` is a URL under the URL of the package that defines the
 * error schema, followed by `problems/` and its code in lowercase with
 * hyphens: NOT_FOUND is https://contracts.codeforamerica.org/core/problems/not-found.
 */

/** The media type an error is sent as (RFC 9457). */
const PROBLEM_JSON = 'application/problem+json';

/** The codes a response's schema narrows its error to, or none. */
function narrowedCodes(response) {
  const schema = response?.content?.[PROBLEM_JSON]?.schema;
  return (schema?.allOf ?? []).flatMap((part) => part?.properties?.code?.enum ?? []);
}

/**
 * @param {import('../types.js').Doc[]} docs - A contract set
 * @returns {Record<string, { code: string, type: string|null, title: string, description: string, statuses: number[] }>}
 *   By code. `type` is null when the error schema's document has no URL.
 */
export function readProblems(docs) {
  const source = docs.find((doc) => Array.isArray(doc.content?.Error?.properties?.code?.oneOf));
  if (!source) return {};
  const base = source.url ? new URL('../', source.url).href : null;

  // The codes each shared response, such as NotFound, carries.
  const shared = new Map(Object.entries(source.content)
    .filter(([name]) => name !== 'Error')
    .map(([name, response]) => [name, narrowedCodes(response)]));
  // The statuses each code is carried with, from every API's responses.
  const statuses = new Map();
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    for (const item of Object.values(doc.content?.paths ?? {})) {
      for (const operation of Object.values(item ?? {})) {
        for (const [status, response] of Object.entries(operation?.responses ?? {})) {
          const name = typeof response?.$ref === 'string' ? response.$ref.split('#/').pop() : null;
          const codes = name && shared.has(name) ? shared.get(name) : narrowedCodes(response);
          for (const code of codes) (statuses.get(code) ?? statuses.set(code, new Set()).get(code)).add(Number(status));
        }
      }
    }
  }

  return Object.fromEntries(source.content.Error.properties.code.oneOf.map(({ const: code, title, description }) => [code, {
    code,
    type: base ? `${base}problems/${code.toLowerCase().replace(/_/g, '-')}` : null,
    title: title ?? code,
    description: description ?? '',
    statuses: [...(statuses.get(code) ?? [])].sort((a, b) => a - b),
  }]));
}
