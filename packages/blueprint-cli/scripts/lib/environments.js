/**
 * The environments blueprint-release releases a build for, and what each is
 * called: every rule about naming one is here, so nothing else decides it.
 *
 * An environment is given one of two ways, never both:
 *
 * - A folder (--environment, repeatable), as Kustomize keeps an overlay
 *   folder per environment: the environment is named after the folder. Its
 *   values are the folder's `.env`; each OpenAPI Overlay document in it is an
 *   overlay, applied in name order; its `routing.yaml`, if it has one, is
 *   where its calls go; and every other file in it, its subfolders' too, is
 *   config the release carries, such as a tool's settings for that
 *   environment, at the same path. What a release never carries is left out,
 *   as npm leaves the same out of a package: `.env` and `.env.*`, which
 *   hold values, and may hold secrets; `.git`; and `.DS_Store`.
 *
 *     environments/dev-browser-hybrid/.env
 *     environments/dev-browser-hybrid/sign-in.yaml
 *     environments/dev-browser-hybrid/routing.yaml
 *     environments/dev-browser-hybrid/portal.yaml
 *
 * - Its files: --env-variables, with --env-overlay for each overlay,
 *   --routing and --config for each other file: one environment, named after
 *   its env file. `production.env` is production; `.env.production` is too,
 *   as Vite names a mode's file; a plain `.env` is named after its folder, as
 *   with the folder option.
 *
 * Each release is written in a folder of its name, so a name has to be one
 * folder's name, `dist` is refused, since post-release writes there, and two
 * environments of one name are refused.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { load } from '@codeforamerica/blueprint-core';

/** Names an environment can't have: the folders a release's output holds besides releases. */
export const RESERVED = ['dist'];

/** A name a release's folder can have: no slash, and not `.` or `..`. */
const VALID = /^(?!\.\.?$)[^/\\]+$/;

/**
 * The name of the environment an env file holds the values of.
 *
 * @param {string} envFile - Its path
 * @returns {string} `production` for `production.env` or `.env.production`;
 *   for a plain `.env`, its folder's name
 * @throws {Error} When the name can't be told from the file's
 */
export function environmentName(envFile) {
  const file = basename(envFile);
  const name = file === '.env' ? basename(dirname(resolve(envFile)))
    : file.startsWith('.env.') ? file.slice('.env.'.length)
      : file.endsWith('.env') ? file.slice(0, -'.env'.length)
        : null;
  if (!name) {
    throw new Error(`${envFile} doesn't name its environment. Call it NAME.env or .env.NAME, or put a .env in a folder named for the environment.`);
  }
  return name;
}

/**
 * The environments given, each with its name, values and overlays read.
 *
 * @param {{ environment?: string[], envVariables?: string, envOverlay?: string[], routing?: string, config?: string[] }} given -
 *   Folders, or one environment's files
 * @returns {{ name: string, envFile: string, overlays: object[], routing: string|null, config: { from: string, path: string }[], from: string }[]}
 *   envFile: the env file's text; routing: its routing file's path; config:
 *   each other config file, where it is and its path in the release's
 *   config; from: where the environment was given, for messages
 * @throws {Error} When both ways or neither are used, a file or folder is
 *   missing, a name can't be told or is refused, or two share a name
 */
export function environmentsOf({ environment = [], envVariables, envOverlay = [], routing, config = [] }) {
  if (environment.length && (envVariables || envOverlay.length || routing || config.length)) {
    throw new Error('Give environments as folders (--environment) or as one environment\'s files (--env-variables, --env-overlay, --routing, --config), not both.');
  }
  if (!environment.length && !envVariables) {
    throw new Error('Name the environment to release for: --environment=FOLDER, a folder with its .env and overlays, or --env-variables=FILE.');
  }
  const environments = environment.length
    ? environment.map(fromFolder)
    : [fromFiles(envVariables, envOverlay, routing, config)];

  const seen = new Map();
  for (const { name, from } of environments) {
    if (!VALID.test(name)) throw new Error(`${from} is named ${name}, which can't be a folder's name.`);
    if (RESERVED.includes(name)) throw new Error(`${from} is named ${name}, which a release keeps for other things. Rename it.`);
    if (seen.has(name)) throw new Error(`${seen.get(name)} and ${from} are both environment ${name}. Give each its own name.`);
    seen.set(name, from);
  }
  return environments;
}

/** The routing file in an environment's folder, when it has one. */
export const ROUTING = 'routing.yaml';

/** What a release never carries of an environment's folder. */
const LEFT_OUT = (name) => name === '.env' || name.startsWith('.env.') || name === '.git' || name === '.DS_Store';

/** Every file under a folder, as paths within it, leaving out what a release never carries. */
function filesIn(dir, within = '') {
  return readdirSync(join(dir, within), { withFileTypes: true })
    .filter((entry) => !LEFT_OUT(entry.name))
    .flatMap((entry) => (entry.isDirectory()
      ? filesIn(dir, within ? `${within}/${entry.name}` : entry.name)
      : entry.isFile() ? [within ? `${within}/${entry.name}` : entry.name] : []))
    .sort();
}

/** An environment from its folder: its files, each sorted by what it is. */
function fromFolder(folder) {
  const dir = resolve(folder);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`The environment ${folder} is not a folder.`);
  const envFile = join(dir, '.env');
  if (!existsSync(envFile)) throw new Error(`The environment ${folder} has no .env, the file of its values.`);
  const files = filesIn(dir);
  // An overlay, at the top of the folder, is a document with OpenAPI
  // Overlay's `overlay` version, as core tells one.
  const overlays = files.filter((file) => !file.includes('/') && file.endsWith('.yaml') && isOverlay(join(dir, file)));
  const routing = files.includes(ROUTING) ? join(dir, ROUTING) : null;
  const config = files.filter((file) => !overlays.includes(file) && file !== ROUTING).map((file) => ({ from: join(dir, file), path: file }));
  return { name: basename(dir), envFile: readFileSync(envFile, 'utf8'), overlays: overlays.map((file) => readOverlay(join(dir, file))), routing, config, from: folder };
}

/** An environment from its files. */
function fromFiles(envVariables, envOverlay, routing, config) {
  const file = resolve(envVariables);
  if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`The env file ${envVariables} does not exist.`);
  for (const other of [routing, ...config].filter(Boolean)) {
    if (!existsSync(resolve(other)) || !statSync(resolve(other)).isFile()) throw new Error(`${other} is not a file.`);
  }
  return {
    name: environmentName(file),
    envFile: readFileSync(file, 'utf8'),
    overlays: envOverlay.map((overlay) => readOverlay(resolve(overlay))),
    routing: routing ? resolve(routing) : null,
    config: config.map((other) => ({ from: resolve(other), path: basename(other) })),
    from: envVariables,
  };
}

/** Whether a YAML file is an OpenAPI Overlay document. */
function isOverlay(path) {
  return load({ path, relativePath: basename(path) }).type === 'overlay';
}

/** An overlay, parsed. */
function readOverlay(path) {
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`The environment overlay ${path} is not a file.`);
  return load({ path, relativePath: basename(path) }).content;
}
