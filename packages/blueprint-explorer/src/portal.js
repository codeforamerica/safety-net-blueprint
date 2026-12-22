/**
 * A portal: the explorer's documentation of a build (site.js), with what
 * runs the contracts added: the mock, Try it on the API reference, Scenarios
 * and the playground, and the environments a reader switches between, each
 * from its release, as a developer portal's environment toggle switches
 * servers. Static reference docs with an interactive layer added, as Redoc's
 * docs and Swagger UI's Try it are separate pieces; and the environments, as
 * a single-page app built once is given its configuration for each
 * deployment (lib/environment-script.js). Like the mock server, it takes
 * releases and needs nothing outside them, and the build.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import { discover, load } from '@codeforamerica/blueprint-core';
import { addEnvironments, contractsScript, environmentFile, environmentsList, routingScript, ENVIRONMENTS } from './lib/environment-script.js';
import { addSignInReturn } from './lib/control-panel.js';
import { anyScheme } from './try-it/sign-in.js';
import { addTryIt } from './lib/operation-page.js';
import { buildMock } from './try-it/build-mock.js';
import { build as buildScenarios } from './try-it/build.js';
import { build as buildPlayground } from './playground/build.js';
import { build as buildComponents } from './web-components/build.js';
import { packagesWithComponents, writeComponents } from './lib/web-components.js';
import { build as buildHub } from './hub.js';
import { unlinkHiddenSections } from './site.js';
import { addSiteTabs } from './lib/site-tabs.js';
import { setRepository } from './lib/paths.js';
import { addContextTabs } from './lib/context-tabs.js';
import { domainsFromContracts } from './context-map/resolve-config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** The explorer's npm name, the folder its site has in a build's dist. */
const EXPLORER = '@codeforamerica/blueprint-explorer';

/** A folder's manifest, or {} when it has none. */
const manifestOf = (dir) => {
  const path = join(dir, '.blueprint/manifest.yaml');
  return existsSync(path) ? yaml.load(readFileSync(path, 'utf8')) ?? {} : {};
};

let checkSettings;
/** Check portal settings against contracts/schemas/portal-settings.yaml. */
function settingsCheck() {
  checkSettings ??= new Ajv2020({ allErrors: true }).compile(yaml.load(readFileSync(resolve(__dirname, '../contracts/schemas/portal-settings.yaml'), 'utf8')));
  return checkSettings;
}

/**
 * Put a portal together.
 *
 * @param {object} options
 * @param {string} options.build - A build, with the explorer's site in its dist
 * @param {string[]} options.releases - Releases of that build, in the order the
 *   reader's menu shows them, the first the default
 * @param {string} options.out - Where the portal goes; anything there is replaced
 * @param {string} [options.clients] - The set's TypeScript clients, with the
 *   fetch transport, which the playground's components call
 * @returns {Promise<string[]>} The environments, by name
 * @throws {Error} When the build has no explorer site, a release isn't of that
 *   build, two share a name, its portal settings are wrong, or its routing
 *   doesn't fit it
 */
export async function buildPortal({ build, releases, out, clients }) {
  const built = manifestOf(build);
  const site = join(build, built.dist ?? 'dist', EXPLORER);
  if (!existsSync(join(site, 'index.html'))) {
    throw new Error(`${build} has no explorer site in ${join(built.dist ?? 'dist', EXPLORER)}. A set gets one by listing ${EXPLORER} among its devDependencies.`);
  }
  if (!releases.length) throw new Error('Name the releases the portal switches between, each with --release.');

  const environments = [];
  for (const dir of releases) {
    const manifest = manifestOf(dir);
    if (!manifest.build || manifest.build !== built.build) {
      throw new Error(`${dir} was released from another build than ${build}, so its contracts aren't the site's. Release it again from this build.`);
    }
    const name = manifest.environment ?? basename(dir);
    if (environments.some((environment) => environment.name === name)) throw new Error(`Two releases are environment ${name}.`);
    const config = join(dir, manifest.config ?? 'config');
    const settingsFile = join(config, 'portal.yaml');
    const settings = existsSync(settingsFile) ? yaml.load(readFileSync(settingsFile, 'utf8')) ?? {} : {};
    const check = settingsCheck();
    if (!check(settings)) {
      throw new Error(`${settingsFile} doesn't match portal-settings.yaml: ${check.errors.map((e) => `${e.instancePath || '(top level)'} ${e.message}`).join('; ')}.`);
    }
    const routing = existsSync(join(config, 'routing.yaml')) ? join(config, 'routing.yaml') : null;
    environments.push({ name, docs: discover(dir).map(load), routing, settings });
  }

  rmSync(out, { recursive: true, force: true });
  cpSync(site, out, { recursive: true });

  // What runs the contracts, from the build and the explorer's settings,
  // which the set's blueprint.yaml in the build gives, the same as the
  // documentation was made from. Files they name are in the site already.
  const docs = discover(build).map(load);
  const set = docs.find((doc) => doc.type === 'package' && doc.relativePath === 'blueprint.yaml');
  const config = { name: 'Blueprint', ...(set?.content?.packages?.[EXPLORER] ?? {}), repository: setRepository(docs) };
  const { hide = [] } = config;
  buildMock({ contentDir: out });
  addTryIt(out);
  if (!hide.includes('scenarios')) buildScenarios({ contentDir: out, docs, config });
  // The packages' web components, for the playground and each context's
  // Components tab; they run where the set's clients are given.
  const packages = packagesWithComponents(docs);
  const live = Boolean(clients) && packages.length > 0;
  if (live) writeComponents(out, packages, clients);
  if (!hide.includes('web-components')) await buildComponents({ contentDir: out, docs, config, packages, live });
  if (!hide.includes('playground')) buildPlayground({ contentDir: out, docs, config, configDir: out, clients });
  // The home page again, with cards for what's been added, and the control
  // panel now that there's a mock.
  buildHub({ contentDir: out, docs, config });
  // Again, with tabs for the sections just added, and a set with one
  // context's row on their pages.
  addContextTabs(out, domainsFromContracts(docs));
  addSiteTabs(out, config);
  unlinkHiddenSections(out, hide);
  addEnvironments(out);
  for (const { name, docs, routing, settings } of environments) {
    const file = join(out, environmentFile(name));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, await routingScript({ name, docs, routing, settings }) + contractsScript({ name, docs }));
  }
  // Calls in an environment need someone signed in when its portal settings
  // name a sign-in client and its contracts say how.
  writeFileSync(join(out, ENVIRONMENTS), environmentsList(environments.map((environment) => ({
    ...environment,
    signIn: Boolean(environment.settings.oauth && anyScheme(environment.docs)),
  }))));
  // Where the sign-in popup returns to, when an environment signs in.
  if (environments.some((environment) => environment.settings.oauth)) addSignInReturn(out);
  return environments.map((environment) => environment.name);
}
