/**
 * A site's environments, at build time (config.yaml's `environments`).
 *
 * Each names its overlay, as blueprint-release's --env-overlay reads, which
 * changes how callers sign in where that differs; its env file, the values
 * for the `${VAR}`s as NAME=value lines, as --env-variables reads; its
 * routing; and its sign-in client.
 * The build reads them here, writes the first one's release for the
 * reference pages (releaseTo), and puts every one on the page for the
 * explorer to apply when the reader picks it (site-routing.js, then
 * try-it/environments.js).
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import yaml from 'js-yaml';
import { discover, load, release } from '@codeforamerica/blueprint-core';
import { loadConfig } from './config.js';

/**
 * The release of a site that lists no environments: no overlay and no values.
 */
export const NO_ENVIRONMENT = Object.freeze({ name: 'no environment', overlays: [], envFile: '' });

/**
 * The environments config.yaml lists, each with its files read, or none.
 *
 * @param {string} configDir
 * @returns {Array<{ name: string, overlays: object[], envFile: string, routing: string|null, sign_in: object|null }>}
 * @throws {Error} When a file it names isn't there
 */
export function readEnvironments(configDir) {
  const { environments = [] } = loadConfig(configDir);
  const read = (named, what) => {
    const file = join(configDir, named);
    if (!existsSync(file)) throw new Error(`config.yaml's environment ${what} names ${named}, but ${file} doesn't exist.`);
    return readFileSync(file, 'utf8');
  };
  return environments.map((environment) => ({
    name: environment.name,
    overlays: (environment.overlays ?? []).map((named) => yaml.load(read(named, `${environment.name}'s overlays`))),
    envFile: environment.variables ? read(environment.variables, `${environment.name}'s variables`) : '',
    routing: environment.routing ?? null,
    sign_in: environment.sign_in ?? null,
  }));
}

/**
 * An environment's release of a build, as blueprint-release makes it.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {{ name: string, overlays?: object[], envFile?: string }} [environment]
 * @returns {import('@codeforamerica/blueprint-core').Doc[]}
 * @throws {Error} Naming the environment, when its overlay changes more than sign-in, or a `${VAR}` has no value
 */
export function releaseFor(docs, environment = NO_ENVIRONMENT) {
  try {
    return release(docs, { overlays: environment.overlays ?? [], envFile: environment.envFile ?? '' }).docs;
  } catch (error) {
    throw new Error(`The ${environment.name} release: ${error.message}`);
  }
}

/**
 * Write an environment's release of built contracts to a folder, as
 * blueprint-release would, for the page builders that read contracts from
 * one.
 *
 * @param {string} builtDir - The build
 * @param {{ name: string, overlays: object[], envFile: string }} environment
 * @param {string} outDir
 */
export function releaseTo(builtDir, environment, outDir) {
  const docs = releaseFor(discover(builtDir).map(load), environment);
  rmSync(outDir, { recursive: true, force: true });
  for (const doc of docs) {
    const file = join(outDir, doc.relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, yaml.dump(doc.content, { lineWidth: -1, noRefs: true }));
  }
  // The build's manifest, which marks the release as built and gives its
  // files back their URLs, as blueprint-release copies it.
  if (existsSync(join(builtDir, '.blueprint'))) cpSync(join(builtDir, '.blueprint'), join(outDir, '.blueprint'), { recursive: true });
}

/**
 * Write the release of the build the reference pages show: the first
 * environment config.yaml lists, or with none, the build released with no
 * overlay and no values. The CLI's blueprint-build-explorer builds the pages
 * from it, and the page releases the build for the environment the reader
 * picks.
 *
 * @param {string} builtDir - The build
 * @param {string} configDir - Where config.yaml is
 * @param {string} outDir - Where to write the release
 * @returns {{ name: string|null }} The environment released, null for none
 */
export function releaseEnvironment(builtDir, configDir, outDir) {
  const [first] = readEnvironments(configDir);
  releaseTo(builtDir, first ?? NO_ENVIRONMENT, outDir);
  return { name: first?.name ?? null };
}
