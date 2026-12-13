/**
 * Checking a value against a definition in one of the framework's defs/
 * files, such as an extension in extensions.yaml or a validator's Output in
 * validators.yaml, and saying what's wrong when it doesn't match. Each file is
 * compiled once, as the set has it, overlays applied.
 */

import Ajv2020 from 'ajv/dist/2020.js';

// Compiled by file and, since each loading of a set is a new object, by what
// the file says, so a set loaded again isn't compiled again.
const compiled = new WeakMap();
const byText = new Map();

function compile(definitions) {
  const text = JSON.stringify(definitions);
  if (!byText.has(text)) {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    ajv.addSchema(definitions);
    byText.set(text, ajv);
  }
  return byText.get(text);
}

/**
 * The check for one of a defs file's definitions, or undefined when it has none of that name.
 *
 * @param {object} definitions - A defs file, with its $id
 * @param {string} name - A key of its $defs
 * @returns {import('ajv').ValidateFunction|undefined}
 */
export function definitionCheck(definitions, name) {
  if (!compiled.has(definitions)) compiled.set(definitions, compile(definitions));
  if (!definitions.$defs?.[name]) return undefined;
  return compiled.get(definitions).getSchema(`${definitions.$id}#/$defs/${name}`);
}

/**
 * What a failed check says: each distinct problem, at the part of the value it's about.
 *
 * @param {import('ajv').ErrorObject[]} errors
 * @returns {string}
 */
export function describeFailure(errors) {
  const said = errors
    .filter((error) => error.keyword !== 'if')
    .map((error) => `${error.instancePath ? `${error.instancePath.slice(1).replace(/\//g, '.')} ` : ''}${error.message}`);
  return [...new Set(said)].join('; ');
}
