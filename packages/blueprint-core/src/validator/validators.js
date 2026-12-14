/**
 * Checks that look across the contract set: core's own, and the ones each
 * package brings for its own contract types, such as "the operation this
 * names exists". Both have one interface, which base-contracts/defs/
 * validators.yaml defines: a command, in any language, that reads the set
 * (Input) as JSON on stdin and writes what it found (Output) as JSON on
 * stdout, as a protoc plugin reads its request and writes its response. Both
 * run here, and each one's Output is checked against that definition before
 * anything is reported.
 *
 * A package lists its validators in its blueprint.yaml (`validators`), each a
 * command run with the package's folder as its working directory. Every
 * installed package's validators run, with no opt-in, as a TypeSpec library's
 * $onValidate runs when the library is imported. The package's folder is found
 * the way discover finds the package, so a build, which holds only contracts,
 * is checked by the validators of the packages installed where it's
 * validated. Commands run with spawnSync, which keeps validate synchronous.
 *
 * A package's validator shows each finding under its package's name
 * (`@x/checklists/duplicate-item-id`), and reports only on contracts whose
 * $schema is one of its own package's schemas, so one package can't fail
 * another's contracts. What goes wrong with one — not run, exiting with an
 * error, printing something that isn't an Output — is an error on its
 * package's blueprint.yaml.
 *
 * Core's checks are one command of the same kind (core-checks.js). One that
 * fails, or prints something that isn't an Output, is a bug in core, and
 * throws.
 */

import { spawnSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { locate } from '../packages.js';
import { readPackageJson } from '../read-package.js';
import { followRef, indexByRelativePath, pointerInto, splitRef } from '../ref-lookup.js';
import { definitionCheck, describeFailure } from './definitions.js';

/** Core's own checks, as a validator like any package's. */
const CORE = [process.execPath, join(dirname(fileURLToPath(import.meta.url)), 'core-checks.js')];

/**
 * Run a validator's command on the set, as JSON, and return what it printed.
 * Throws an error with the rule to report when the command can't run, exits
 * with an error, or prints something that isn't JSON.
 *
 * @param {string[]} command - The program and its arguments
 * @param {string} cwd - The folder it runs in
 * @param {string} input - The Input, as JSON
 * @returns {*} What it printed, parsed
 */
function run(command, cwd, input) {
  const fail = (rule, message) => Object.assign(new Error(message), { rule });
  const result = spawnSync(command[0], command.slice(1), { cwd, input, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  // A broken pipe from a program that ran and exited only means it didn't read
  // all of its input, which it needn't; it's judged by how it exited.
  const ranAndExited = result.error?.code === 'EPIPE' && (result.status !== null || result.signal !== null);
  if (result.error && !ranAndExited) throw fail('validator-not-run', `couldn't be run: ${result.error.message}`);
  if (result.status !== 0) {
    const said = result.stderr.trim();
    throw fail('validator-failed', `exited with ${result.status ?? result.signal}${said ? `: ${said}` : '.'}`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch (err) {
    throw fail('validator-output-invalid', `printed something that isn't JSON: ${err.message}`);
  }
}

/**
 * What's wrong with a validator's output, or null when it's an Output.
 *
 * @param {*} output
 * @param {object} definitions - defs/validators.yaml, as the set has it
 * @returns {string|null}
 */
function outputProblem(output, definitions) {
  const check = definitionCheck(definitions, 'Output');
  if (!check(output)) return `printed something that isn't a list of findings: ${describeFailure(check.errors)} (against validators.yaml#/$defs/Output).`;
  return null;
}

/**
 * The folder of the package a blueprint.yaml belongs to: its own folder when
 * that's the package, as in a set read from source; a folder above it that's
 * the package, as for a package's build of itself, the way Node lets a
 * package import itself by name; or else the package installed where Node
 * would find it from there, as for a build of a set that uses it.
 */
function packageDir(doc) {
  const own = dirname(doc.path);
  for (let dir = own; ; dir = dirname(dir)) {
    if (readPackageJson(dir)?.name === doc.package) return dir;
    if (dirname(dir) === dir) break;
  }
  return locate(doc.package, own);
}

/**
 * The Input, as JSON: each document's fields, and what its refs() and
 * model() return, as data, so a validator in any language has what a Doc's
 * helpers give. An external ref also names the document it points at, and
 * its target there, as resolveRef finds it. An OpenAPI model's resources name
 * their parent by its item path instead of linking it, since JSON can't hold
 * the loop.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {string}
 */
export function inputOf(docs) {
  const byRelativePath = indexByRelativePath(docs);
  const pathByRelativePath = new Map(docs.filter((d) => d.relativePath).map((d) => [d.relativePath, d.path]));
  const byUrl = new Map([
    ...docs.filter((d) => typeof d.content?.$id === 'string').map((d) => [d.content.$id, d]),
    ...docs.filter((d) => d.url).map((d) => [d.url, d]),
  ]);

  const refsOf = (doc) => {
    let refs;
    try { refs = doc.refs(); } catch { return []; }
    return [...refs].map(([ref, entry]) => {
      if (!entry.external) return { ref, ...entry, document: doc.path };
      const { file, pointer } = splitRef(ref);
      const byAddress = byUrl.get(file);
      if (byAddress) {
        const target = pointerInto(byAddress.content, pointer);
        return { ref, ...entry, resolved: target !== undefined, target: target ?? null, document: byAddress.path };
      }
      const found = followRef(ref, byRelativePath, doc.relativePath);
      return { ref, ...entry, resolved: Boolean(found), target: found?.node ?? null, document: found ? pathByRelativePath.get(found.relativePath) ?? null : null };
    });
  };

  const modelOf = (doc) => {
    let model;
    try { model = doc.model(); } catch { return null; }
    if (!model?.resources) return model ?? null;
    return {
      ...model,
      resources: model.resources.map((r) => ({
        name: r.name,
        parent: r.parent ? r.parent.path('item') : null,
        collection: r.collection,
        item: r.item,
        paths: { collection: r.path('collection'), item: r.path('item') },
      })),
    };
  };

  return JSON.stringify({
    docs: docs.map((doc) => ({
      path: doc.path,
      relativePath: doc.relativePath,
      url: doc.url,
      package: doc.package,
      type: doc.type,
      domain: doc.domain,
      capability: doc.capability,
      api: doc.api,
      protocols: doc.protocols,
      adapter: doc.adapter,
      content: doc.content,
      refs: refsOf(doc),
      model: modelOf(doc),
    })),
  });
}

/** One package's validators: each its command, or the finding saying why none can run. */
function packageValidators(doc) {
  const problem = (rule, message) => ({ problem: { rule, message, path: doc.path } });

  if (!doc.package) {
    return [problem('validator-without-package', 'This blueprint.yaml lists validators, but its folder has no package.json with a name. A validator\'s findings are reported under its package\'s name; give the folder a package.json.')];
  }
  const dir = packageDir(doc);
  if (!dir) {
    return [problem('validator-package-not-installed', `${doc.package} lists validators, but isn't installed where this is validated, so they can't run. Install it, or validate where it's installed.`)];
  }
  return doc.content.validators.map(({ command }) => ({ command, dir }));
}

/**
 * Run core's validators and every installed package's.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {object} definitions - defs/validators.yaml, as the set has it
 * @returns {{ errors: Map<string, object[]>, warnings: Map<string, object[]> }}
 *   Findings by the path of the document each is about
 */
export function validatorFindings(docs, definitions) {
  const errors = new Map();
  const warnings = new Map();
  const add = (finding) => {
    const map = finding.severity === 'warning' ? warnings : errors;
    const docPath = finding.path.split('#')[0];
    const { severity, ...reported } = finding;
    map.set(docPath, [...(map.get(docPath) ?? []), reported]);
  };
  const byPath = new Map(docs.map((doc) => [doc.path, doc]));
  const input = inputOf(docs);

  let core;
  try {
    core = run(CORE, process.cwd(), input);
  } catch (err) {
    throw new Error(`Core's checks ${err.message}`);
  }
  const coreProblem = outputProblem(core, definitions);
  if (coreProblem) throw new Error(`Core's checks ${coreProblem}`);
  for (const finding of core) {
    if (!byPath.has(finding.path.split('#')[0])) {
      throw new Error(`Core's checks reported ${finding.rule} on ${finding.path}, which isn't a document in the set.`);
    }
    add(finding);
  }

  const declaring = docs.filter((doc) => doc.type === 'package' && Array.isArray(doc.content?.validators));
  if (declaring.length === 0) return { errors, warnings };

  const byUrl = new Map([
    ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, doc]),
    ...docs.filter((doc) => doc.url).map((doc) => [doc.url, doc]),
  ]);

  for (const doc of declaring) {
    for (const { problem, command, dir } of packageValidators(doc)) {
      if (problem) { add(problem); continue; }
      const listed = command.join(' ');
      const fail = (rule, message) => add({ rule, message, path: doc.path });

      let output;
      try {
        output = run(command, dir, input);
      } catch (err) {
        fail(err.rule, `${doc.package}'s validator ${listed} ${err.message}`);
        continue;
      }
      const problemWithOutput = outputProblem(output, definitions);
      if (problemWithOutput) {
        fail('validator-output-invalid', `${doc.package}'s validator ${listed} ${problemWithOutput}`);
        continue;
      }

      for (const finding of output) {
        const target = byPath.get(finding.path.split('#')[0]);
        if (!target) {
          fail('validator-unknown-document', `${doc.package}'s validator ${listed} reported ${finding.rule} on ${finding.path}, which isn't a document in the set.`);
          continue;
        }
        if (byUrl.get(target.content?.$schema)?.package !== doc.package) {
          fail('validator-out-of-scope', `${doc.package}'s validator ${listed} reported ${finding.rule} on ${finding.path}, whose $schema isn't one of ${doc.package}'s schemas. A validator reports only on contracts of its own package's types.`);
          continue;
        }
        add({ ...finding, rule: `${doc.package}/${finding.rule}` });
      }
    }
  }

  return { errors, warnings };
}
