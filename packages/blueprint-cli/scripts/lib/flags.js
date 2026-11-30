/**
 * A command's flags, parsed with Node's util.parseArgs: `--name=value` or
 * `--name value`, and a boolean as `--name`. An unknown flag, or one missing
 * its value, stops the command with the error.
 */

import { parseArgs } from 'node:util';

/**
 * @param {Record<string, import('node:util').ParseArgsOptionConfig>} options - As util.parseArgs takes them
 * @param {object} [settings]
 * @param {Record<string, string>} [settings.deprecated] - A former flag name to its
 *   current one: given, it warns and counts as the current one
 * @param {boolean} [settings.positionals] - Whether the command takes positional arguments,
 *   returned as `_`
 * @param {string[]} [settings.args] - Defaults to the process's
 * @returns {Record<string, any>}
 */
export function parseFlags(options, { deprecated = {}, positionals = false, args = process.argv.slice(2) } = {}) {
  const all = { ...options };
  for (const [former, current] of Object.entries(deprecated)) {
    const { default: _default, short: _short, ...config } = options[current];
    all[former] = config;
  }
  let parsed;
  try {
    parsed = parseArgs({ args, options: all, allowPositionals: positionals, strict: true });
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
  const values = { ...parsed.values };
  for (const [former, current] of Object.entries(deprecated)) {
    if (values[former] === undefined) continue;
    warnDeprecated(`--${former}`, `--${current}`);
    values[current] = options[current].multiple
      ? [...(values[current] ?? []), ...values[former]]
      : (values[current] ?? values[former]);
    delete values[former];
  }
  return positionals ? { ...values, _: parsed.positionals } : values;
}

/** Warn that a flag or command was renamed. */
export function warnDeprecated(former, current) {
  console.warn(`${former} is deprecated and will be removed in a future minor version: use ${current}.`);
}
