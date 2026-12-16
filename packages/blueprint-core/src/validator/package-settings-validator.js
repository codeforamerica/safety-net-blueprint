/**
 * The set's settings for the packages it uses: its blueprint.yaml's
 * `packages`, each section under a package's npm name, checked against the
 * JSON Schema the package names with `settingsSchema`, one of its own
 * contracts. A package with a `settingsSchema` the set gives no section is
 * checked as `{}`, so a schema that requires something fails a set that
 * leaves it out.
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
 * A check of one settings schema: it, and the documents its $refs reach, by
 * URL or $id, registered by their URL.
 *
 * @param {import('../types.js').Doc} schemaDoc
 * @param {Map<string, import('../types.js').Doc>} byUrl
 * @returns {Function}
 */
function compile(schemaDoc, byUrl) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  const added = new Set();
  const add = (doc) => {
    if (added.has(doc.url)) return;
    added.add(doc.url);
    ajv.addSchema({ ...doc.content, $id: doc.content.$id ?? doc.url });
    for (const ref of refsIn(doc.content)) {
      const target = byUrl.get(new URL(ref, doc.content.$id ?? doc.url).href.split('#')[0]);
      if (target) add(target);
    }
  };
  add(schemaDoc);
  return ajv.getSchema(schemaDoc.content.$id ?? schemaDoc.url);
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
    const url = doc.content?.settingsSchema;
    if (typeof url !== 'string') continue;
    const schemaDoc = byUrl.get(url);
    if (!schemaDoc) {
      findings.push({
        rule: 'settings-schema-not-found',
        message: `${name}'s settingsSchema is ${url}, which is no document in the set. Name one of the package's own contracts by its URL.`,
        path: at(doc, 'settingsSchema'),
      });
      continue;
    }
    const check = compile(schemaDoc, byUrl);
    if (set && !check(sections[name] ?? {})) {
      findings.push({
        rule: 'package-settings-invalid',
        message: `The settings for ${name} don't match its settings schema, ${url}: ${describeFailure(check.errors)}.`,
        path: sections[name] ? at(set, 'packages', name) : at(set),
      });
    }
  }
  return findings;
}
