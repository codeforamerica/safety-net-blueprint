/**
 * An API's inline examples, checked against the schemas they illustrate.
 *
 * An example under `components.examples` is matched to a schema by its key,
 * without the `Example` and number at its end (`ApplicationExample1` is an
 * `Application`); one whose schema the document doesn't declare is left alone.
 *
 * The schema's `$ref`s are followed within the set, by relative path or by the
 * URL a package gives a file, as the build reads them: nothing is read from
 * disk or fetched. A `$ref` the set doesn't have is reported once, by
 * `unresolved-external-ref`, so here it accepts anything.
 *
 * This was the mock server's to check, by reading each file and inlining its
 * `$ref`s with a third-party library, which fetched any URL it couldn't place.
 * It's a check on the contracts, so it's core's, and runs at build and release.
 */

import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { followRef, indexByRelativePath, isRemoteRef, pointerInto, splitRef } from '../ref-lookup.js';

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);

/**
 * @param {import('../../types.js').Doc} doc - An OpenAPI document
 * @param {Map<string, *>} byRelativePath - The set's documents by relative path
 * @param {Map<string, { content: *, relativePath: string|null }>} byUrl - By URL or `$id`
 * @returns {{ rule: string, message: string, path: string }[]}
 */
export function inlineExampleErrors(doc, byRelativePath, byUrl) {
  const examples = doc.content?.components?.examples;
  const schemas = doc.content?.components?.schemas;
  if (!examples || !schemas) return [];

  const errors = [];
  for (const [key, example] of Object.entries(examples)) {
    const value = example?.value;
    if (!value || typeof value !== 'object') continue;
    const schema = schemas[key.replace(/Example\d+$/, '')];
    if (!schema) continue;

    const resolved = inline(schema, { content: doc.content, relativePath: doc.relativePath }, { byRelativePath, byUrl }, []);
    if (ajv.validate(resolved, value)) continue;
    // A schema reached two ways, such as through allOf, can report one fault twice.
    const messages = new Set((ajv.errors ?? []).map((error) => {
      const said = error.keyword === 'enum' ? `must be one of ${error.params.allowedValues.join(', ')}` : error.message;
      return `Example '${key}'${error.instancePath}: ${said}`;
    }));
    for (const message of messages) {
      errors.push({ rule: 'invalid-example', message, path: `${doc.relativePath ?? doc.path}#/components/examples/${key}` });
    }
  }
  return errors;
}

/**
 * A schema with every `$ref` in it replaced by what it names.
 *
 * @param {*} node
 * @param {{ content: *, relativePath: string|null }} where - The document `node` is in
 * @param {{ byRelativePath: Map, byUrl: Map }} set
 * @param {string[]} following - Refs being followed, so a schema that refers to itself ends
 * @returns {*}
 */
function inline(node, where, set, following) {
  if (Array.isArray(node)) return node.map((item) => inline(item, where, set, following));
  if (!node || typeof node !== 'object') return node;

  if (typeof node.$ref === 'string') {
    const { $ref, ...beside } = node;
    const target = lookUp($ref, where, set);
    const id = `${target?.where.relativePath ?? ''}${$ref}`;
    // Not in the set (reported elsewhere), or a schema that contains itself:
    // anything is accepted there.
    const named = target && !following.includes(id)
      ? inline(target.node, target.where, set, [...following, id])
      : {};
    // In JSON Schema 2020-12, keywords beside a $ref apply as well as it.
    return Object.keys(beside).length ? { allOf: [named], ...inline(beside, where, set, following) } : named;
  }

  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, inline(v, where, set, following)]));
}

/** The node a `$ref` names, and the document it's in, or null. */
function lookUp(ref, where, { byRelativePath, byUrl }) {
  if (ref.startsWith('#')) {
    const node = pointerInto(where.content, ref.slice(1));
    return node === undefined ? null : { node, where };
  }
  const { file, pointer } = splitRef(ref);
  if (isRemoteRef(file)) {
    const doc = byUrl.get(file);
    const node = doc && pointerInto(doc.content, pointer);
    return node === undefined || node === null ? null : { node, where: doc };
  }
  const found = followRef(ref, byRelativePath, where.relativePath);
  return found ? { node: found.node, where: { content: found.content, relativePath: found.relativePath } } : null;
}

/**
 * Every OpenAPI document's example errors in a set, by document and example.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @returns {Map<string, string[]>} `relativePath#ExampleKey` to its messages
 */
export function exampleErrorsIn(docs) {
  const byRelativePath = indexByRelativePath(docs);
  const byUrl = new Map([
    ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, { content: doc.content, relativePath: doc.relativePath }]),
    ...docs.filter((doc) => doc.url).map((doc) => [doc.url, { content: doc.content, relativePath: doc.relativePath }]),
  ]);
  const found = new Map();
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    for (const error of inlineExampleErrors(doc, byRelativePath, byUrl)) {
      const key = `${doc.relativePath ?? doc.path}#${error.path.split('/').pop()}`;
      found.set(key, [...(found.get(key) ?? []), error.message]);
    }
  }
  return found;
}
