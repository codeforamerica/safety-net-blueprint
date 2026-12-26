/**
 * The explorer's settings, as a contract set gives them in its blueprint.yaml
 * (packages, '@codeforamerica/blueprint-explorer'), which validation checks
 * against the settingsSchema in the explorer's own blueprint.yaml before the
 * explorer runs.
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const schema = yaml.load(readFileSync(resolve(__dirname, '../../blueprint.yaml'), 'utf8')).settingsSchema;

/** Each section's folder in the site, by its name in the settings (sections). */
const FOLDERS = {
  overview: 'context-map',
  scenarios: 'scenarios',
  'api-reference': 'api-reference',
  events: 'event-catalog',
  'data-dictionary': 'data-dictionaries',
  rules: 'rules-docs',
  playground: 'playground',
  docs: 'docs',
};

/** The site's sections, as the settings name them, from the schema. */
export const SECTIONS = Object.keys(schema.properties.sections.properties);
const unplaced = SECTIONS.filter((name) => !FOLDERS[name]);
if (unplaced.length) throw new Error(`The settings schema names sections with no folder in config.js: ${unplaced.join(', ')}.`);

/** A section's folder in the site: overview → context-map. */
export const folderOf = (section) => FOLDERS[section];

/** One section's settings, {} when the site gives none. */
export const sectionSettings = (config, section) => config.sections?.[section] ?? {};

/** The sections the settings hide. */
export const hiddenSections = (config) => SECTIONS.filter((section) => sectionSettings(config, section).hide);

/** The domains the settings hide, by name. */
export const hiddenDomains = (config) => Object.entries(config.domains ?? {})
  .filter(([, settings]) => settings?.hide).map(([name]) => name);

/** The site's own pages the menu leaves out, by their names in the pages folder: ['fake-sign-in']. */
export const hiddenMenuPages = (config) => Object.entries(config.menu?.pages ?? {})
  .filter(([, settings]) => settings?.hide).map(([name]) => name);

/** The resources the settings hide, as [domain, resource] pairs: [['platform', 'metrics']]. */
export const hiddenResources = (config) => Object.entries(config.domains ?? {})
  .flatMap(([domain, settings]) => Object.entries(settings?.resources ?? {})
    .filter(([, resource]) => resource?.hide).map(([name]) => [domain, name]));
