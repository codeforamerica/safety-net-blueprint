/**
 * What the code samples generators share: for each OpenAPI document, an
 * overlay adding one sample to each of its operations' x-codeSamples, written
 * by the generator's own language.
 *
 * What a caller fills in is left as an OpenAPI runtime expression in double
 * braces, `{{$request.path.applicationId}}`, which Try it fills from its form.
 * Every parameter is written, optional ones too, so a sample shows the whole
 * call; Try it leaves out an optional one its form leaves empty. No
 * credentials are: the environment decides how callers sign in, and the
 * explorer adds its headers when it shows a sample.
 */

import yaml from 'js-yaml';
import { dereferenceDoc } from '../src/lib/dereference.js';

const METHODS = ['get', 'put', 'post', 'patch', 'delete'];

/** A same-document `$ref`'s target, or what isn't one as it is. */
const local = (doc, node) => (typeof node?.$ref === 'string' && node.$ref.startsWith('#/')
  ? node.$ref.slice(2).split('/').reduce((at, key) => at?.[key], doc.content) : node);

/** The name of the document's schema a parameter as written refers to, through a `$ref` to the parameter itself. */
const schemaNameOf = (doc, written) => {
  const ref = local(doc, written)?.schema?.$ref;
  return typeof ref === 'string' && ref.startsWith('#/components/schemas/') ? ref.split('/').pop() : null;
};

/** A value the caller fills in, as an OpenAPI runtime expression: spot('path.applicationId'). */
export const spot = (expression) => `{{$request.${expression}}}`;

/**
 * One operation, as a sample is written from it.
 *
 * @typedef {object} SampleOperation
 * @property {object} doc - Its document, as the generator was given it
 * @property {string} server - The document's server, without a trailing slash
 * @property {string} path - As the document writes it
 * @property {string} method - Upper case
 * @property {object} operation - Dereferenced
 * @property {(where: string) => { name: string, schema?: object, schemaName: string|null }[]} parametersIn - Its
 *   parameters in one place, its path item's and its own, each with the name of the
 *   document's schema it refers to, as `#/components/schemas/NAME`, or null
 * @property {string|undefined} type - Its body's content type; none without a body
 */

/**
 * @param {object[]} docs - The set, as a generator is given it
 * @param {{ lang: string, suffix: string, write: (op: SampleOperation) => string|null }} language -
 *   The sample's `lang`, the end of each overlay's file name, and the sample of
 *   one operation, or null for one it can't write
 * @returns {Promise<{ path: string, content: string }[]>} The overlays, one for each document with operations
 */
export async function sampleOverlays(docs, { lang, suffix, write }) {
  const files = [];
  for (const doc of docs.filter((d) => d.type === 'openapi' && d.content?.paths)) {
    const spec = await dereferenceDoc(doc, docs);
    const server = (spec.servers?.[0]?.url ?? '').replace(/\/$/, '');
    const actions = Object.entries(spec.paths).flatMap(([path, item]) => METHODS
      .filter((method) => item?.[method])
      .flatMap((method) => {
        const operation = item[method];
        const raw = doc.content.paths[path];
        const written = [...(raw?.parameters ?? []), ...(raw?.[method]?.parameters ?? [])];
        const parameters = [...(item.parameters ?? []), ...(operation.parameters ?? [])]
          .map((parameter, i) => ({ ...parameter, schemaName: schemaNameOf(doc, written[i]) }));
        const parametersIn = (where) => parameters.filter((p) => p?.in === where);
        const type = Object.keys(operation.requestBody?.content ?? {})[0];
        const source = write({ doc, server, path, method: method.toUpperCase(), operation, parametersIn, type });
        return source === null ? [] : [{ target: `$.paths['${path}'].${method}`, update: { 'x-codeSamples': [{ lang, source }] } }];
      }));
    if (!actions.length) continue;
    const overlay = { overlay: '1.0.0', info: { title: `${lang} samples for ${doc.relativePath}`, version: '1.0.0' }, extends: doc.url ?? doc.relativePath, actions };
    files.push({ path: `${doc.relativePath.replace(/\.yaml$/, '')}-${suffix}.yaml`, content: yaml.dump(overlay, { lineWidth: -1 }) });
  }
  return files;
}
