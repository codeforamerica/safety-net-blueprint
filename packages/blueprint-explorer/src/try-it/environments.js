/**
 * The site's environments, in the page: which one the reader picked, and the
 * contracts, routing and sign-in that come with it.
 *
 * A portal is built once, the same for every environment, and each release
 * adds its environment (lib/environment-script.js): its contracts as
 * released, with its addresses and sign-in, its routing and its sign-in
 * client, in environments/NAME.js. environments.js lists the ones released,
 * the first the default, as a single-page app loads its configuration for
 * the deployment it's in. Picking one loads its script; the page releases
 * nothing itself. The pick is kept for the browser tab, and each environment
 * keeps its own records, stubs and sign-in, under a scope of its own.
 */

/**
 * An environment's own scope: the mock's folder and its name, so its records,
 * stubs and sign-in are kept apart from another environment's.
 *
 * @param {string} scope - The mock's folder
 * @param {string} name
 */
export const environmentScope = (scope, name) => `${scope}#${encodeURIComponent(name)}`;

/** The environments the site lists, by name, as environments.js put them on the page. */
export const environments = () => globalThis.BlueprintExplorer?.environments ?? [];

/** What the environment picked for the tab is kept under, before the mock's folder: the portal's list reads it too (lib/environment-script.js). */
export const CHOSEN = 'blueprint-mock-environment:';
/** Set, before the mock's folder, while the page reloads to switch environments, so the reload keeps what's saved (lib/control-panel.js). */
export const SWITCHING = 'blueprint-mock-switching:';
const keyFor = (scope) => `${CHOSEN}${scope}`;

/**
 * The environment picked for the tab: the one stored, or else the first the
 * site lists. Null for a site that lists none.
 *
 * @param {string} scope - The mock's folder, the same for every environment
 */
export function chosenEnvironment(scope) {
  const listed = environments();
  if (!listed.length) return null;
  let name = null;
  try { name = sessionStorage.getItem(keyFor(scope)); } catch { /* the first, then */ }
  return listed.find((environment) => environment.name === name) ?? listed[0];
}

/**
 * Pick an environment for the tab. The page reloads to apply it, before
 * anything runs, as a portal's environment switch does.
 *
 * @param {string} scope
 * @param {string} name
 */
export function chooseEnvironment(scope, name) {
  try { sessionStorage.setItem(keyFor(scope), name); } catch { /* this page only */ }
}

/** The environment the page loaded, for what reads it later: routing and sign-in. */
let applied = null;
export const currentEnvironment = () => applied;

/** Whether the page runs against the mock: the site's first environment. */
export const inSandbox = () => !applied || applied.name === environments()[0]?.name;

/**
 * An environment's script, loaded with a classic <script>, so the page works
 * opened from disk as well as served.
 *
 * @param {string} name
 * @param {string} scope - The mock's folder, beside environments/
 * @returns {Promise<object>} What it defines: its name, contracts, version, routing and sign-in
 */
function load(name, scope) {
  const loaded = () => globalThis.BlueprintExplorer?.loaded?.[name];
  if (loaded()) return Promise.resolve(loaded());
  const src = new URL(`../environments/${encodeURIComponent(name)}.js`, scope).href;
  return new Promise((resolve, reject) => document.head.append(Object.assign(document.createElement('script'), {
    src,
    onload: () => (loaded() ? resolve(loaded()) : reject(new Error(`${src} defined no environment ${name}`))),
    onerror: () => reject(new Error(`The environment ${name} couldn't be loaded from ${src}`)),
  })));
}

/**
 * The site as the picked environment has it: its contracts as released, a
 * version and a scope of its own, so its records, stubs and sign-in are kept
 * apart from another environment's.
 *
 * @param {{ scope: string }} site - The mock's folder
 * @param {{ first?: boolean }} [options] - first: use the first environment the
 *   site lists, whatever was picked, as the Scenarios page does, since
 *   scenarios run against the mock
 * @returns {Promise<{ contracts: object, version: string, scope: string, environment: object }>}
 * @throws {Error} When the site lists no environment, or its script doesn't load
 */
export async function inEnvironment({ scope }, { first = false } = {}) {
  const picked = first ? environments()[0] : chosenEnvironment(scope);
  if (!picked) throw new Error('This site lists no environments, so nothing runs the contracts.');
  const environment = await load(picked.name, scope);
  applied = environment;
  return {
    contracts: environment.contracts,
    version: environment.version,
    scope: environmentScope(scope, environment.name),
    environment,
  };
}
