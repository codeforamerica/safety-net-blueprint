/**
 * Running a package's commands: its validators (validator/validators.js) and
 * its generators (generators.js). Each is a program in any language that
 * reads the contract set as JSON on stdin and writes what it produced as JSON
 * on stdout, as a protoc plugin reads its request and writes its response.
 * What's here is what the two share: running a command, the input every one
 * reads, and finding the package's folder, which is where it runs.
 */

import { spawnSync } from 'child_process';
import { dirname } from 'path';
import { locate } from './packages.js';
import { readPackageJson } from './read-package.js';
import { extract } from './extract.js';

/**
 * Run a validator's or generator's command on the set, as JSON, and return
 * what it printed. Throws an error with the rule to report when the command
 * can't run, exits with an error, or prints something that isn't JSON.
 *
 * Its stdout is the JSON it returns, and nothing else. Its stderr is for
 * people, such as progress and errors, and goes straight to the terminal as it
 * writes it, as an npm script's or a git hook's does.
 *
 * @param {string[]} command - The program and its arguments
 * @param {string} cwd - The folder it runs in
 * @param {string} input - The Input, as JSON
 * @param {'validator'|'generator'} kind - What it is, which the rules name
 * @returns {*} What it printed, parsed
 */
export function run(command, cwd, input, kind) {
  const fail = (rule, message) => Object.assign(new Error(message), { rule });
  const result = spawnSync(command[0], command.slice(1), { cwd, input, encoding: 'utf8', maxBuffer: 1024 ** 3, stdio: ['pipe', 'pipe', 'inherit'] });
  // A broken pipe from a program that ran and exited only means it didn't read
  // all of its input, which it needn't; it's judged by how it exited.
  const ranAndExited = result.error?.code === 'EPIPE' && (result.status !== null || result.signal !== null);
  if (result.error && !ranAndExited) throw fail(`${kind}-not-run`, `couldn't be run: ${result.error.message}`);
  if (result.status !== 0) {
    throw fail(`${kind}-failed`, `exited with ${result.status ?? result.signal}. What it wrote to stderr is above.`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch (err) {
    throw fail(`${kind}-output-invalid`, `printed something that isn't JSON: ${err.message}`);
  }
}

/**
 * The folder of the package a blueprint.yaml belongs to: its own folder when
 * that's the package, as in a set read from source; a folder above it that's
 * the package, as for a package's build of itself, the way Node lets a
 * package import itself by name; or else the package installed where Node
 * would find it from there, as for a build of a set that uses it.
 */
export function packageDir(doc) {
  const own = dirname(doc.path);
  for (let dir = own; ; dir = dirname(dir)) {
    if (readPackageJson(dir)?.name === doc.package) return dir;
    if (dirname(dir) === dir) break;
  }
  return locate(doc.package, own);
}

/**
 * The Input, as JSON: the Docs as they are, since a Doc is plain data (its
 * fields, its `refs` and its `model`), and `extracts`, everything core's
 * extract() reads out of the whole set, so a validator or generator in any
 * language has what a JavaScript one could ask core for.
 *
 * @param {import('./types.js').Doc[]} docs
 * @returns {string}
 */
export function commandInput(docs) {
  return JSON.stringify({ docs, extracts: extractsOf(docs) });
}

/**
 * Everything core's extract() reads out of the whole set, one entry for each
 * of its types but `docs`: the `extracts` of a command's Input. An entry is null
 * when the set can't produce it, which validation reports where it fails.
 *
 * @param {import('./types.js').Doc[]} docs
 * @returns {object}
 */
export function extractsOf(docs) {
  const read = (type) => {
    try {
      return extract(docs, type) ?? null;
    } catch {
      return null;
    }
  };
  return {
    relationships: read('relationships'),
    stateMachines: read('state-machines'),
    compositions: read('compositions'),
    rules: read('rules'),
    slaTypes: read('sla-types'),
    metrics: read('metrics'),
    config: read('config'),
    registries: read('registries'),
    examples: read('examples'),
    operations: read('operations'),
    references: read('references'),
  };
}
