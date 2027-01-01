/**
 * The problems an error can be, as the contracts define them: each entry of
 * the platform's problems registry, whose ids an error's `code` takes (from
 * every file of it, a set's own included), with its Problem Details `type`,
 * its `title` and what it means, and the statuses the set's responses carry
 * it with. Read out by `extract(docs, 'problems')`, for whatever writes
 * an error or documents one.
 *
 * A problem's `type` is a URL under the URL of the package whose file defines
 * it, followed by `problems/` and its code in lowercase with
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
 *   By code, in code order. `type` is null when the file defining it is in no
 *   package with a URL.
 */
export function readProblems(docs) {
  const files = docs.filter((doc) => doc.type === 'registry' && doc.content?.type === 'problems' && (doc.domain ?? doc.content?.domain) === 'platform');
  if (!files.length) return {};
  // Each package's URL, from its blueprint.yaml, for the problems its files define.
  const urlOf = new Map(docs.filter((doc) => doc.type === 'package' && doc.content?.url).map((doc) => [doc.package, doc.content.url]));

  // The codes each shared response, such as NotFound, carries.
  const shared = new Map(docs.filter((doc) => doc.content?.Error?.properties?.code)
    .flatMap((doc) => Object.entries(doc.content).filter(([name]) => name !== 'Error'))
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

  const problems = {};
  for (const file of files) {
    const base = urlOf.get(file.package) ?? null;
    for (const [code, entry] of Object.entries(file.content.entries ?? {})) {
      problems[code] = {
        code,
        type: base ? `${base}problems/${code.toLowerCase().replace(/_/g, '-')}` : null,
        title: entry?.title ?? code,
        description: entry?.description ?? '',
        statuses: [...(statuses.get(code) ?? [])].sort((a, b) => a - b),
      };
    }
  }
  return Object.fromEntries(Object.entries(problems).sort(([a], [b]) => a.localeCompare(b)));
}
