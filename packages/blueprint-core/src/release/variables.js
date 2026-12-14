/**
 * Fill in the `${VAR}` placeholders in a released contract set.
 *
 * The build carries a placeholder through as written, into everything
 * generated from the document it's in: a ruleset's `${INCOME_LIMIT}` is in its
 * graph and its API too. Release fills them all in from the environment's
 * values, as Flux substitutes variables after applying a Kustomize overlay, so
 * every document gets the same value.
 *
 * A placeholder that is a whole value takes the type its value reads as, as
 * substituting into the YAML text would give: `${INCOME_LIMIT}` with `150` is
 * the number 150, so a field of `type: number` stays one. A placeholder inside
 * other text stays text.
 *
 * A placeholder with no value is left exactly as written and reported, rather
 * than blanked: release refuses a set with one.
 *
 * The values come from the environment's env file, which the caller reads and
 * passes as text (parseEnvFile).
 */

import { load } from '../load.browser.js';

const PLACEHOLDER = /\$\{([^}]+)\}/g;
const WHOLE = /^\$\{([^}]+)\}$/;

/**
 * An env file's values: NAME=value lines, blank lines and `#` comments
 * skipped, surrounding quotes stripped. The file declares the names; `env`
 * overrides the value of a name it declares, and supplies no others, so a
 * machine's own variables never reach a release.
 *
 * @param {string} text
 * @param {Record<string, string|undefined>} [env]
 * @returns {Record<string, string>}
 */
export function parseEnvFile(text, env = {}) {
  const values = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at === -1) continue;
    const name = trimmed.slice(0, at).trim();
    let value = trimmed.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[name] = env[name] ?? value;
  }
  return values;
}

/**
 * @param {import('../../types.js').Doc[]} docs
 * @param {Record<string, string>} variables
 * @returns {{ docs: import('../../types.js').Doc[], warnings: string[], applied: string[], unresolved: string[] }}
 */
export function substituteVariables(docs, variables = {}) {
  const unresolved = new Set();
  const applied = [];
  const result = docs.map((doc) => {
    if (!JSON.stringify(doc.content ?? null).includes('${')) return doc;
    const content = substituteNode(doc.content, variables, (name) => unresolved.add(name));
    applied.push(`Filled in variables -> ${doc.relativePath ?? doc.path}`);
    return load({ ...doc, content });
  });
  const names = [...unresolved].sort();
  const warnings = names.map((name) => `No value for \${${name}}; left as written.`);
  return { docs: result, warnings, applied, unresolved: names };
}

/** A value as YAML would read it: a number, true, false or null, else the text. */
function typed(value) {
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(value)) return Number(value);
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  return value;
}

function substituteNode(node, variables, onUnresolved) {
  if (typeof node === 'string') {
    const whole = node.match(WHOLE);
    if (whole) {
      if (whole[1] in variables) return typed(variables[whole[1]]);
      onUnresolved(whole[1]);
      return node;
    }
    return node.replace(PLACEHOLDER, (literal, name) => {
      if (name in variables) return variables[name];
      onUnresolved(name);
      return literal;
    });
  }
  if (node === null || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((item) => substituteNode(item, variables, onUnresolved));
  // Keys as text: a key is always a string.
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [
    key.replace(PLACEHOLDER, (literal, name) => (name in variables ? variables[name] : (onUnresolved(name), literal))),
    substituteNode(value, variables, onUnresolved),
  ]));
}
