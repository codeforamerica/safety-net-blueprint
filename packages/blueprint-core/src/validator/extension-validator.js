/**
 * Each x- extension a contract has, checked against the framework's
 * definition of it (base-contracts/defs/extensions.yaml), so the shape of
 * every extension is stated in one place anyone can read and $ref. An x-
 * field the definitions don't name, a package's own, isn't checked.
 *
 * Where an extension may go, and what it must agree with in other contracts,
 * a definition can't say; the checks that know stay where they are.
 */

import Ajv2020 from 'ajv/dist/2020.js';

/** Keys whose values are named things, such as a schema's properties or a registry's entries, not places an extension goes. */
const NAMING = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'entries']);

const compiled = new WeakMap();

/** A validator for each extension the definitions name, compiled once for them. */
function validatorsFor(definitions) {
  if (!compiled.has(definitions)) {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    ajv.addSchema(definitions);
    const validators = new Map(Object.keys(definitions.$defs ?? {})
      .filter((name) => name.startsWith('x-'))
      .map((name) => [name, ajv.getSchema(`${definitions.$id}#/$defs/${name}`)]));
    compiled.set(definitions, validators);
  }
  return compiled.get(definitions);
}

/** What a failed check says: each distinct problem, at the part of the value it's about. */
function describe(errors) {
  const said = errors
    .filter((error) => error.keyword !== 'if')
    .map((error) => `${error.instancePath ? `${error.instancePath.slice(1).replace(/\//g, '.')} ` : ''}${error.message}`);
  return [...new Set(said)].join('; ');
}

/**
 * @param {import('../types.js').Doc} doc
 * @param {object|null} definitions - extensions.yaml, as the set has it
 * @returns {{ rule: string, message: string, path: string }[]}
 */
export function extensionErrors(doc, definitions) {
  if (!definitions || doc.type === 'overlay' || doc.content?.$id === definitions.$id) return [];
  const validators = validatorsFor(definitions);
  const errors = [];
  const visit = (node, pointer, parentKey) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, `${pointer}/${i}`, null));
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      const at = `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      const check = !NAMING.has(parentKey) && validators.get(key);
      if (check && !check(value)) {
        errors.push({
          rule: 'extension-shape',
          message: `${key} at ${at || '/'}: ${describe(check.errors)} (against extensions.yaml#/$defs/${key})`,
          path: `${doc.path}#${at}`,
        });
      }
      visit(value, at, key);
    }
  };
  visit(doc.content, '', null);
  return errors;
}
