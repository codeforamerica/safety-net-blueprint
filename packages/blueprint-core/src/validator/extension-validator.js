/**
 * Each x- extension a contract has, checked against the framework's
 * definition of it (base-contracts/defs/extensions.yaml), so the shape of
 * every extension is stated in one place anyone can read and $ref. An x-
 * field the definitions don't name, a package's own, isn't checked.
 *
 * Where an extension may go, and what it must agree with in other contracts,
 * a definition can't say; the checks that know stay where they are.
 */

import { definitionCheck, describeFailure } from './definitions.js';

/** Keys whose values are named things, such as a schema's properties or a registry's entries, not places an extension goes. */
const NAMING = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'entries']);

/**
 * @param {import('../types.js').Doc} doc
 * @param {object|null} definitions - extensions.yaml, as the set has it
 * @returns {{ rule: string, message: string, path: string }[]}
 */
export function extensionErrors(doc, definitions) {
  if (!definitions || doc.type === 'overlay' || doc.content?.$id === definitions.$id) return [];
  const errors = [];
  const visit = (node, pointer, parentKey) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, `${pointer}/${i}`, null));
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      const at = `${pointer}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      const check = !NAMING.has(parentKey) && key.startsWith('x-') && definitionCheck(definitions, key);
      if (check && !check(value)) {
        errors.push({
          rule: 'extension-shape',
          message: `${key} at ${at || '/'}: ${describeFailure(check.errors)} (against extensions.yaml#/$defs/${key})`,
          path: `${doc.path}#${at}`,
        });
      }
      visit(value, at, key);
    }
  };
  visit(doc.content, '', null);
  return errors;
}
