/**
 * Which fields of a `blueprint.yaml` are settings (settings.js). Apart from
 * the rest of settings.js, which needs a YAML library, so a page that reads a
 * set's settings, as its manifest does (manifest.js), doesn't load one.
 */

/** The fields of a `blueprint.yaml` that are settings, not where the files are. */
export const SETTING_NAMES = ['capabilities', 'events', 'relationships', 'casing', 'pagination', 'search', 'outputs', 'packages'];

/**
 * The settings among a `blueprint.yaml`'s fields.
 *
 * @param {object} config - A parsed `blueprint.yaml`
 * @returns {object} Only the settings it makes
 */
export function settingsOf(config) {
  return Object.fromEntries(SETTING_NAMES.filter((name) => config?.[name] !== undefined).map((name) => [name, config[name]]));
}
