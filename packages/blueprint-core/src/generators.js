/**
 * What packages add to the build: each one's generators (blueprint.yaml,
 * `generators`), commands in any language that read the contract set as JSON
 * on stdin, the same input a validator reads, and write the files they add
 * as JSON on stdout (base-contracts/defs/generators.yaml).
 *
 * A generator names its phase, after the step of the build or release it
 * follows, and core's build or release runs it there, so no caller runs one
 * at the wrong moment: `build` runs the build:validate phase's at its end,
 * once the set it assembled passes validation, and returns their files. The
 * build:load, build:overlay and release phases are refused until they're
 * run.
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

import { join } from 'path';
import { readYaml } from './load.js';
import { baseContractsDir } from './paths.js';
import { FRAMEWORK, docIn } from './manifest.js';
import { commandInput, packageDir, run } from './package-commands.js';
import { definitionCheck, describeFailure } from './validator/definitions.js';

/** The phases a generator can name, each after the step of the build or release it follows. */
export const PHASES = ['build:load', 'build:overlay', 'build:validate', 'release'];

/** The phases nothing runs yet. */
const NOT_YET = ['build:load', 'build:overlay', 'release'];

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
  throw new Error(`Generators in the ${[...new Set(unrun.map((g) => g.phase))].join(', ')} phase aren't run yet: ${named.join('; ')}. Only the build:validate phase is.`);
}

/**
 * Run every installed package's generators of one phase.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {string} phase
 * @returns {{ package: string, path: string, content: string, encoding?: 'base64' }[]}
 *   The files they add, each `path` under generated/PACKAGE-NAME/
 * @throws {Error} When a generator can't run, fails, or returns something
 *   that isn't an Output, or two of a package's files share a path
 */
export function runGenerators(docs, phase) {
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
      const where = `generated/${packageName}/${path}`;
      if (taken.has(where)) throw new Error(`${named} and ${taken.get(where)} both write ${where}.`);
      taken.set(where, named);
      files.push({ package: packageName, path: where, content, ...(encoding ? { encoding } : {}) });
    }
  }
  return files;
}
