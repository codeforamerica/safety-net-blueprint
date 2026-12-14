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

import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { commandInput, packageDir, run } from '../package-commands.js';
import { definitionCheck, describeFailure } from './definitions.js';

/** Core's own checks, as a validator like any package's. */
const CORE = [process.execPath, join(dirname(fileURLToPath(import.meta.url)), 'core-checks.js')];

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
  const input = commandInput(docs);

  let core;
  try {
    core = run(CORE, process.cwd(), input, 'validator');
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
        output = run(command, dir, input, 'validator');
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
