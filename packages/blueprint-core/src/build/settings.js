/**
 * A contract set's settings: the choices its `blueprint.yaml` makes for the
 * whole set, the packages it uses included, as Kustomize's
 * `kustomization.yaml` holds `namePrefix` beside the patches it applies.
 *
 *   capabilities: [transcripts]
 *   events: { source: https://dss.ca.gov/ }
 *   relationships: { style: links-only }
 *   casing: camelCase
 *   pagination: { style: offset }
 *   search: { style: simple }
 *   outputs: { generators: generated }
 *
 * `schemas/blueprint-schema.yaml` says what each may be. Some values it
 * allows aren't implemented yet, and are refused here rather than ignored, so
 * a set never gets something other than what it chose.
 *
 * These were once a `config:` block in an overlay, from before a set had a
 * `blueprint.yaml`. An overlay changes documents, and settings change none,
 * so an overlay that still has one is refused with the lines to move.
 */

import yaml from 'js-yaml';

/** The fields of a `blueprint.yaml` that are settings, not where the files are. */
export const SETTING_NAMES = ['capabilities', 'events', 'relationships', 'casing', 'pagination', 'search', 'outputs'];

/** Values the schema allows that nothing implements yet, and what works today. */
const NOT_YET = [
  { name: 'casing', value: (settings) => settings.casing, works: 'camelCase' },
  { name: 'pagination.style', value: (settings) => settings.pagination?.style, works: 'offset' },
  { name: 'search.style', value: (settings) => settings.search?.style, works: 'simple' },
];

/**
 * The settings among a `blueprint.yaml`'s fields.
 *
 * @param {object} config - A parsed `blueprint.yaml`
 * @returns {object} Only the settings it makes
 */
export function settingsOf(config) {
  return Object.fromEntries(SETTING_NAMES.filter((name) => config?.[name] !== undefined).map((name) => [name, config[name]]));
}

/**
 * Refuse a setting whose value isn't implemented yet.
 *
 * @param {object} settings
 * @throws {Error} Naming each one and the value that works today
 */
export function refuseNotYet(settings) {
  const refused = NOT_YET.filter(({ value, works }) => value(settings) !== undefined && value(settings) !== works);
  if (refused.length === 0) return;
  throw new Error(
    refused.map(({ name, value, works }) => `${name}: ${value(settings)} isn't implemented yet; only ${works} works so far.`).join('\n') +
      '\nRemove it, or set it to the value that works.',
  );
}

/** `config:` keys that are no setting now, and what to do instead. */
const GONE = {
  'x-event-type-prefix': 'event types are no longer prefixed. To say which deployment sent an event, give events.source, ' +
    'the URL its events are from, such as https://dss.ca.gov/.',
};

/** Each `config:` key an overlay used, and where it goes in `blueprint.yaml`. */
const MOVED = {
  'x-capabilities': (value) => ({ capabilities: value }),
  'x-relationship': (value) => ({ relationships: value }),
  'x-casing': (value) => ({ casing: value }),
  'x-pagination': (value) => ({ pagination: value }),
  'x-search': (value) => ({ search: value }),
};

/**
 * Refuse overlays that still carry a `config:` block, with the lines to put in
 * `blueprint.yaml` in its place.
 *
 * @param {object[]} overlays - Parsed overlay documents
 * @throws {Error} Naming each overlay and what to write instead
 */
export function refuseOverlayConfig(overlays) {
  const withConfig = (overlays ?? []).filter((overlay) => overlay?.config && typeof overlay.config === 'object');
  if (withConfig.length === 0) return;

  const moved = {};
  const gone = [];
  const unknown = [];
  for (const overlay of withConfig) {
    for (const [key, value] of Object.entries(overlay.config)) {
      if (MOVED[key]) Object.assign(moved, MOVED[key](value));
      else if (GONE[key]) gone.push(`${key}: ${GONE[key]}`);
      else unknown.push(key);
    }
  }
  // As they'd be written, one line each.
  const lines = Object.keys(moved).length
    ? yaml.dump(moved, { flowLevel: 1, lineWidth: -1 }).trimEnd().split('\n').map((line) => `  ${line}`)
    : ['  (nothing)'];
  const names = withConfig.map((overlay, i) => overlay.info?.title ?? `overlay ${i + 1}`).join(', ');

  throw new Error(
    `${names} sets config, which the build no longer reads from overlays: settings change no document, so they ` +
      "aren't an overlay's. Move them to your set's blueprint.yaml, beside your contracts:\n\n" +
      lines.join('\n') +
      (gone.length ? `\n\n${gone.join('\n')}` : '') +
      (unknown.length ? `\n\n(${unknown.join(', ')} ${unknown.length === 1 ? 'is no setting' : 'are no settings'}; leave ${unknown.length === 1 ? 'it' : 'them'} out.)` : '') +
      '\n\nThen remove config from the overlay, and build with --spec=blueprint.yaml. A set that uses no packages ' +
      'needs nothing else in its blueprint.yaml.',
  );
}
