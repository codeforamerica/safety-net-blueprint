/**
 * What packages add to the build: each one's generators (blueprint.yaml,
 * `generators`), commands in any language that read the contract set as JSON
 * on stdin, the same input a validator reads, and write the files they add
 * as JSON on stdout (base-contracts/defs/generators.yaml).
 *
 * A generator names its phase, after the step of the build or release it
 * follows, and core's build or release runs it there, so no caller runs one
 * at the wrong moment. In build:load, build:overlay and build:core, what a
 * generator adds joins the set: each `.yaml` file is a contract, as discover
 * reads only `.yaml`, and the steps after the phase apply to it, validation
 * included. A contract that's an overlay is how a generator changes a
 * document already in the set, never by returning a new copy of it: one from
 * build:load applies with the packages' own overlays, one from a later phase
 * right away. `build` runs the build:validate phase's at its end, once the
 * set passes validation, and returns their files. The release phase is
 * refused until it's run.
 *
 * A generator returns its files; it never writes them, and core checks every
 * path before the caller writes anything. A file is text, or a binary file's
 * bytes in base64 with `encoding: base64`.
 *
 * Each package's files go under its own folder, generated/PACKAGE-NAME/, so
 * two packages can't write over each other. What goes wrong with one — not
 * run, exiting with an error, output that isn't an Output, two files at one
 * path — throws, naming the package and the command, since a build missing
 * what a package adds isn't one to use.
 */

import { join, posix } from 'path';
import { readYaml } from './load.js';
import { baseContractsDir } from './paths.js';
import yaml from 'js-yaml';
import { FRAMEWORK, docIn, addressOf, generatedFolder } from './manifest.js';
import { load, withRefsRead } from './load.js';
import { replacementIn } from './overlay/load-ref.js';
import { applyOverlays } from './build/overlays.js';
import { commandInput, packageDir, run } from './package-commands.js';
import { definitionCheck, describeFailure } from './validator/definitions.js';

/** The phases a generator can name, each after the step of the build or release it follows. */
export const PHASES = ['build:load', 'build:overlay', 'build:core', 'build:validate', 'release'];

/** The phases nothing runs yet. */
const NOT_YET = ['release'];

/** The phases whose contracts join the set, so the steps after them apply to what they add. */
const CONTRACT_PHASES = ['build:load', 'build:overlay', 'build:core'];

/** What a generator returns, for a set that doesn't have the definitions. Read once. */
let framework;
function frameworkDefinitions() {
  framework ??= readYaml(join(baseContractsDir, 'defs/generators.yaml'));
  return framework;
}

/**
 * Every installed package's generators, each with the folder it runs in.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ package: string, command: string[], phase: string, dir: string }[]}
 * @throws {Error} When a package with generators has no name or isn't installed
 */
function packageGenerators(docs) {
  return docs
    .filter((doc) => doc.type === 'package' && Array.isArray(doc.content?.generators))
    .flatMap((doc) => {
      if (!doc.package) {
        throw new Error(`${doc.path} lists generators, but its folder has no package.json with a name. A generator's files go under its package's name; give the folder a package.json.`);
      }
      const dir = packageDir(doc);
      if (!dir) {
        throw new Error(`${doc.package} lists generators, but isn't installed where this is built, so they can't run. Install it, or build where it's installed.`);
      }
      return doc.content.generators.map(({ command, phase }) => ({ package: doc.package, command, phase, dir }));
    });
}

/**
 * Refuse a generator in a phase no function runs yet, rather than leave it
 * unrun.
 *
 * @param {import('../types.js').Doc[]} docs
 * @throws {Error} Naming each one
 */
export function refuseUnrunPhases(docs) {
  const unrun = packageGenerators(docs).filter((g) => NOT_YET.includes(g.phase));
  if (unrun.length === 0) return;
  const named = unrun.map((g) => `${g.package}'s ${g.command.join(' ')} (${g.phase})`);
  throw new Error(`Generators in the ${[...new Set(unrun.map((g) => g.phase))].join(', ')} phase aren't run yet: ${named.join('; ')}. Only the ${PHASES.filter((p) => !NOT_YET.includes(p)).join(', ')} phases are.`);
}

/**
 * Run every installed package's generators of one phase.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {string} phase
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting:
 *   the folder the files go under, `generated` without one
 * @returns {{ package: string, path: string, content: string, encoding?: 'base64' }[]}
 *   The files they add, each `path` under generated/PACKAGE-NAME/
 * @throws {Error} When a generator can't run, fails, or returns something
 *   that isn't an Output, or two of a package's files share a path
 */
export function runGenerators(docs, phase, outputs) {
  const generators = packageGenerators(docs).filter((g) => g.phase === phase);
  if (generators.length === 0) return [];

  const definitions = docIn(docs, FRAMEWORK, 'defs/generators.yaml')?.content ?? frameworkDefinitions();
  const check = definitionCheck(definitions, 'Output');
  const input = commandInput(docs);
  const files = [];
  const taken = new Map();

  for (const { package: packageName, command, dir } of generators) {
    const named = `${packageName}'s generator ${command.join(' ')}`;
    let output;
    try {
      output = run(command, dir, input, 'generator');
    } catch (err) {
      throw new Error(`${named} ${err.message}`);
    }
    if (!check(output)) {
      throw new Error(`${named} printed something that isn't a list of files: ${describeFailure(check.errors)} (against generators.yaml#/$defs/Output).`);
    }
    for (const { path, content, encoding } of output) {
      const where = `${generatedFolder(outputs, packageName)}/${path}`;
      if (taken.has(where)) throw new Error(`${named} and ${taken.get(where)} both write ${where}.`);
      taken.set(where, named);
      files.push({ package: packageName, path: where, content, ...(encoding ? { encoding } : {}) });
    }
  }
  return files;
}

/**
 * Run one of the phases whose contracts join the set, and add what they
 * return: each `.yaml` file as a contract, at its place under
 * generated/PACKAGE-NAME/, with the URL its package gives its own files, its
 * prefix and the file's path within the folder, or the `$id` the file
 * declares. Other files are only written, as files. An overlay from
 * build:overlay or build:core is applied now; one from build:load is left for
 * the build to apply with the packages' own overlays.
 *
 * A pass of the build (build.js), with what it adds that isn't a contract as
 * `files`.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {'build:load'|'build:overlay'|'build:core'} phase
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[], files: object[] }}
 * @throws {Error} When a generator fails (runGenerators), a `.yaml` file isn't
 *   YAML, a contract has a URL a document in the set already has, or an
 *   overlay can't be applied
 */
export function addFromGenerators(docs, phase, outputs) {
  if (!CONTRACT_PHASES.includes(phase)) throw new Error(`${phase} isn't a phase whose contracts join the set.`);
  const returned = runGenerators(docs, phase, outputs);
  if (returned.length === 0) return { docs, warnings: [], applied: [], files: [] };

  const urls = new Map(docs.filter((doc) => doc.url).map((doc) => [doc.url, doc.relativePath ?? doc.path]));
  const prefixes = new Map(docs
    .filter((doc) => doc.type === 'package' && doc.package)
    .map((doc) => [doc.package, typeof doc.content?.url === 'string' ? doc.content.url : null]));

  // An overlay's `$ref` names a file the generators returned, relative to the
  // overlay, as a package's overlay names one beside it on disk.
  const textOf = (file) => (file.encoding === 'base64' ? Buffer.from(file.content, 'base64').toString('utf8') : file.content);
  const byPath = new Map(returned.map((file) => [file.path, file]));
  const readFrom = (overlayPath) => (ref) => {
    const [filePath, pointer] = ref.split('#');
    const target = posix.normalize(posix.join(posix.dirname(overlayPath), filePath));
    const file = byPath.get(target);
    if (!file) return { value: null, error: `Replacement file not found among the generators' files: ${target}` };
    try {
      return replacementIn(textOf(file), pointer, filePath);
    } catch (err) {
      return { value: null, error: `Failed to load replacement: ${err.message}` };
    }
  };

  const added = [];
  const files = [];
  for (const file of returned) {
    if (!file.path.endsWith('.yaml')) {
      files.push(file);
      continue;
    }
    let content;
    try {
      content = yaml.load(textOf(file));
    } catch (err) {
      throw new Error(`${file.package}'s generator returned ${file.path}, which isn't YAML: ${err.message}`);
    }
    const prefix = prefixes.get(file.package);
    const url = addressOf(prefix ? prefix + file.path.slice(generatedFolder(outputs, file.package).length + 1) : null, content);
    if (url && urls.has(url)) {
      throw new Error(`${file.package}'s generator returned ${file.path}, whose URL ${url} is ${urls.get(url)}'s too. A URL names one file; give it another path or $id.`);
    }
    if (url) urls.set(url, file.path);
    const doc = load({ path: file.path, relativePath: file.path, url, package: file.package, content });
    added.push(doc.type === 'overlay' ? load({ ...doc, content: withRefsRead(doc.content, doc.path, readFrom(doc.path)) }) : doc);
  }

  const set = [...docs, ...added];
  const applied = added.length ? [`Generators added ${added.map((doc) => doc.relativePath).join(', ')} (${phase})`] : [];
  const overlays = added.filter((doc) => doc.type === 'overlay');
  if (phase === 'build:load' || overlays.length === 0) return { docs: set, warnings: [], applied, files };
  const result = applyOverlays(set, overlays.map((doc) => doc.content));
  return { ...result, applied: [...applied, ...result.applied], files };
}
