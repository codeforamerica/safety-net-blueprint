/**
 * The flags of the explorer's scripts, parsed with Node's util.parseArgs:
 * `--name=value` or `--name value`. An unknown flag stops the script.
 */

import { parseArgs } from 'node:util';
import { resolve } from 'node:path';

/**
 * The flags a script takes, with `--content` and `--spec`. Paths given for
 * `content` and `spec` come back absolute.
 *
 * @param {string} usage - Printed, with exit 1, when a required flag is missing
 * @param {object} [settings]
 * @param {Record<string, import('node:util').ParseArgsOptionConfig>} [settings.options] - The script's other flags
 * @param {string[]} [settings.required] - Flags that must be given
 * @returns {Record<string, any>} Absent flags are null
 */
export function scriptFlags(usage, { options = {}, required = [] } = {}) {
  let values;
  try {
    ({ values } = parseArgs({
      args: process.argv.slice(2),
      options: { content: { type: 'string' }, spec: { type: 'string' }, ...options },
      strict: true,
    }));
  } catch (error) {
    console.error(`${error.message}\n${usage}`);
    process.exit(1);
  }
  if (required.some((name) => values[name] === undefined)) {
    console.error(usage);
    process.exit(1);
  }
  const flags = Object.fromEntries(Object.keys({ content: 0, spec: 0, ...options }).map((name) => [name, values[name] ?? null]));
  for (const name of ['content', 'spec']) if (flags[name]) flags[name] = resolve(process.cwd(), flags[name]);
  return flags;
}
