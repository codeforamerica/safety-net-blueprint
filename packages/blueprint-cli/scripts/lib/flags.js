/**
 * A command's flags, parsed with Node's util.parseArgs: `--name=value` or
 * `--name value`, and a boolean as `--name`. An unknown flag, or one missing
 * its value, stops the command with the error.
 */

import { parseArgs } from 'node:util';

/**
 * @param {Record<string, import('node:util').ParseArgsOptionConfig>} options - As util.parseArgs takes them
 * @param {object} [settings]
 * @param {boolean} [settings.positionals] - Whether the command takes positional arguments,
 *   returned as `_`
 * @param {string[]} [settings.args] - Defaults to the process's
 * @returns {Record<string, any>}
 */
export function parseFlags(options, { positionals = false, args = process.argv.slice(2) } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args, options, allowPositionals: positionals, strict: true });
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
  const values = { ...parsed.values };
  return positionals ? { ...values, _: parsed.positionals } : values;
}
