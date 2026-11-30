/**
 * The site's environments, in the page: which one the reader picked, and the
 * contracts, routing and sign-in that come with it.
 *
 * A site is built from the build, the contracts blueprint-build wrote, and
 * carries each environment's overlay, values for its `${VAR}`s, routing and
 * sign-in (lib/environments.js). Picking one releases the build for it in the
 * page, as blueprint-release does: the release step of the Twelve-Factor
 * App's build, release, run. The pick is kept for the
 * browser tab, and each environment keeps its own records, stubs and sign-in,
 * under a scope of its own.
 *
 * A site that lists none is released with no overlay and no values.
 */

import { extract, generate, release } from '@codeforamerica/blueprint-core/browser';

/** The environments the site lists, as the build put them on the page. */
export const environments = () => globalThis.BlueprintExplorer?.environments ?? [];

const keyFor = (scope) => `blueprint-mock-environment:${scope}`;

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

/** The environment the page applied, for what reads it later: routing and sign-in. */
let applied = null;
export const currentEnvironment = () => applied;

/** Whether the page runs against the mock: the site's first environment, or a site that lists none. */
export const inSandbox = () => !applied || applied === environments()[0];

/**
 * The site as the picked environment has it: the contracts with its release
 * applied, a version and a scope of its own, so its records, stubs and
 * sign-in are kept apart from another environment's.
 *
 * @param {{ contracts: object, version: string, scope: string }} site - As the page has them
 * @param {{ first?: boolean, named?: string|null }} [options] - first: use the first environment the
 *   site lists, whatever was picked, as the Scenarios page does, since
 *   scenarios run against the mock; named: use the one by that name, as the
 *   playground does
 * @returns {{ contracts: object, version: string, scope: string, environment: object|null }}
 */
export function inEnvironment({ contracts, version, scope }, { first = false, named = null } = {}) {
  const environment = named ? (environments().find((e) => e.name === named) ?? null)
    : first ? (environments()[0] ?? null) : chosenEnvironment(scope);
  applied = environment;
  // The site's build checked every environment's release, so this one doesn't throw.
  const { docs } = release(extract(contracts, 'docs'), {
    overlays: environment?.overlays ?? [], envFile: environment?.envFile ?? '',
  });
  if (!environment) return { contracts: generate(docs, 'artifact'), version, scope, environment: null };
  return {
    contracts: generate(docs, 'artifact'),
    version: `${version}:${environment.name}`,
    scope: `${scope}#${encodeURIComponent(environment.name)}`,
    environment,
  };
}
