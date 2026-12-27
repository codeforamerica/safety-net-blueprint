/**
 * The explorer's settings, as a contract set gives them in its blueprint.yaml
 * (packages, '@codeforamerica/blueprint-explorer'), which validation checks
 * against the settingsSchema in the explorer's own blueprint.yaml before the
 * explorer runs.
 *
 * The menu (menu) says what the site shows: its own pages, and what the
 * explorer builds, each with what to leave out of it (hide), by its place in
 * the menu. The rest of the explorer asks the questions below of it.
 */

/** Each section's folder in the site, by its name: overview → context-map. */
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

/** The site's sections, each a folder of pages for every domain. */
export const SECTIONS = Object.keys(FOLDERS);

/** A section's folder in the site: overview → context-map. */
export const folderOf = (section) => FOLDERS[section];

/**
 * The pages under each domain in the menu, by their names in a hide path,
 * with the section each is made by: hiding rules in every domain leaves out
 * the rules section.
 * A domain's Docs is its package's docs, in the docs section with the rest.
 */
export const DOMAIN_PAGES = {
  overview: 'overview',
  guides: 'scenarios',
  resources: 'api-reference',
  rules: 'rules',
  'data-dictionary': 'data-dictionary',
  playground: 'playground',
  docs: null,
};

/** A menu item's name in a hide path: its label in lower case, words joined by dashes. */
export const menuName = (label) => String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * The settings as the explorer reads them: what brands the site at the top,
 * named Blueprint when they give no name.
 *
 * @param {object} [settings] - As the set's blueprint.yaml gives them
 * @throws {Error} When they give no menu
 */
export function siteSettings(settings = {}) {
  if (!settings.menu) {
    throw new Error("The Explorer's settings need a menu: the site's items, top to bottom, such as [{ autogenerate: domains }, { autogenerate: docs }], with the site's own pages by name.");
  }
  return { ...settings, ...settings.brand, name: settings.brand?.name ?? 'Blueprint' };
}

/** What the menu has the explorer build, autogenerate: domains or docs: its item, or null when it has none. */
export const generated = (config, part) => (config.menu ?? []).find((item) => item?.autogenerate === part) ?? null;

/** What to leave out of what the explorer builds, as paths split into names: [['*', 'rules'], ['platform']]. */
export const hidePaths = (config, part) => (generated(config, part)?.hide ?? []).map((path) => path.split('/'));

/** The sections no domain shows: those a path hides in every domain, with * for its domain. */
export const hiddenSections = (config) => hidePaths(config, 'domains')
  .filter((path) => path.length === 2 && path[0] === '*' && DOMAIN_PAGES[path[1]])
  .map((path) => DOMAIN_PAGES[path[1]]);

/** The domains the menu leaves out, by name: platform. */
export const hiddenDomains = (config) => hidePaths(config, 'domains')
  .filter((path) => path.length === 1 && path[0] !== '*').map(([name]) => name);

/** The resources the menu leaves out, as [domain, resource] pairs, * for every domain: [['platform', 'metrics']]. */
export const hiddenResources = (config) => hidePaths(config, 'domains')
  .filter((path) => path.length === 3 && path[1] === 'resources').map(([domain, , name]) => [domain, name]);

/** Whether one of a domain's resources is among the hidden pairs, * standing for every domain. */
export const isHiddenResource = (hidden, domain, name) => hidden.some(([d, n]) => (d === '*' || d === domain) && n === name);

/**
 * Whether a domain's overview says what its package needs, adds to the build
 * and is made of, which is for people packaging contracts: unless the menu
 * leaves it out: overview/package-details, in that domain or every one (*).
 */
export const showsPackageDetails = (config, domain) => !hidePaths(config, 'domains')
  .some((path) => path.length === 3 && (path[0] === '*' || path[0] === domain) && path[1] === 'overview' && path[2] === 'package-details');
