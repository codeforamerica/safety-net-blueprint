/**
 * The set's settings for the packages it uses: its blueprint.yaml's
 * `packages`, each section under a package's npm name, checked against the
 * JSON Schema the package writes in its own blueprint.yaml as
 * `settingsSchema`. A package with a `settingsSchema` the set gives no
 * section is checked as `{}`, so a schema that requires something fails a set
 * that leaves it out.
 */

import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { folderIn } from '../manifest.js';
import { describeFailure } from './definitions.js';
import { at } from './pointer.js';

/** Every $ref in a schema, as written. */
function refsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach((item) => refsIn(item, found));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === '$ref' && typeof item === 'string') found.push(item);
      else refsIn(item, found);
    }
  }
  return found;
}

/**
 * A check of one package's settings schema, with the documents its $refs
 * reach, by URL or $id, registered by their URL.
 *
 * @param {import('../types.js').Doc} pkg - The package's blueprint.yaml
 * @param {Map<string, import('../types.js').Doc>} byUrl
 * @returns {Function}
 */
function compile(pkg, byUrl) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  const added = new Set();
  // The documents a schema's $refs reach, resolved against its $id, or
  // left for Ajv to report when there's nothing to resolve them against.
  const addReached = (schema, base) => {
    for (const ref of refsIn(schema)) {
      if (!base && !/^[a-z][a-z0-9+.-]*:/i.test(ref)) continue;
      const target = byUrl.get(new URL(ref, base).href.split('#')[0]);
      if (!target || added.has(target.url)) continue;
      added.add(target.url);
      ajv.addSchema({ ...target.content, $id: target.content.$id ?? target.url });
      addReached(target.content, target.content.$id ?? target.url);
    }
  };
  const { $schema, ...content } = pkg.content;
  const { settingsSchema, url } = content;
  // JSON Schema's own meta-schema, which Ajv has, says whether it's a schema at all.
  if (!ajv.validateSchema(settingsSchema)) throw new Error(ajv.errorsText(ajv.errors, { dataVar: 'settingsSchema' }));
  // A schema inside a document shares the document's base, so the
  // blueprint.yaml is registered whole, at the package's root, and the schema
  // checked in place: `#/settingsSchema/$defs/...` reaches its own
  // definitions, and a relative $ref resolves as one from a file at the root
  // would.
  const id = url ? new URL('blueprint.yaml', url).href : `urn:blueprint-package:${encodeURIComponent(pkg.package)}`;
  addReached(settingsSchema, url ? id : undefined);
  ajv.addSchema({ ...content, $id: id }, undefined, undefined, false);
  return ajv.getSchema(`${id}#/settingsSchema`);
}

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function packageSettings({ docs }) {
  const findings = [];
  const set = docs.find((doc) => doc.type === 'package' && doc.relativePath && folderIn(doc.relativePath) === '.');
  const sections = set?.content?.packages ?? {};
  const packages = new Map(docs.filter((doc) => doc.type === 'package' && doc.package && doc !== set).map((doc) => [doc.package, doc]));
  const byUrl = new Map([
    ...docs.filter((doc) => doc.url).map((doc) => [doc.url, doc]),
    ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, doc]),
  ]);

  for (const name of Object.keys(sections)) {
    if (!packages.has(name)) {
      findings.push({
        rule: 'unknown-package-settings',
        message: `packages has settings for ${name}, which isn't a contract package the set uses. Install it, or remove its section.`,
        path: at(set, 'packages', name),
      });
    } else if (!packages.get(name).content?.settingsSchema) {
      findings.push({
        rule: 'package-takes-no-settings',
        message: `packages has settings for ${name}, whose blueprint.yaml gives no settingsSchema, so it takes none. Remove its section.`,
        path: at(set, 'packages', name),
      });
    }
  }

  for (const [name, doc] of packages) {
    if (!doc.content?.settingsSchema) continue;
    let check;
    try {
      check = compile(doc, byUrl);
    } catch (error) {
      findings.push({
        rule: 'settings-schema-invalid',
        message: `${name}'s settingsSchema isn't a JSON Schema that can be used: ${error.message}.`,
        path: at(doc, 'settingsSchema'),
      });
      continue;
    }
    if (set && !check(sections[name] ?? {})) {
      findings.push({
        rule: 'package-settings-invalid',
        message: `The settings for ${name} don't match the settingsSchema in its blueprint.yaml: ${describeFailure(check.errors)}.`,
        path: sections[name] ? at(set, 'packages', name) : at(set),
      });
    }
  }
  return findings;
}
