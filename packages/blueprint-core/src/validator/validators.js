/**
 * Checks that look across the contract set: core's own, and the ones each
 * package brings for its own contract types, such as "the operation this
 * names exists". Both have one interface, which base-contracts/defs/
 * validators.yaml defines: a function that takes the set (Input) and returns
 * what it found (Output). Both run here, and each one's Output is checked
 * against that definition before anything is reported.
 *
 * A package lists its validators in its blueprint.yaml (`validators`), each a
 * JavaScript module whose default export is the function. Every installed
 * package's validators run, with no opt-in, as a TypeSpec library's
 * $onValidate runs when the library is imported. Each module is found in the
 * installed package the way discover finds the package, so a build, which
 * holds only contracts, is checked by the validators of the packages
 * installed where it's validated. Modules are loaded with Node's require of
 * an ES module, which keeps validate synchronous.
 *
 * A package's validator gets its own copy of the set, shows each finding
 * under its package's name (`@x/checklists/duplicate-item-id`), and reports
 * only on contracts whose $schema is one of its own package's schemas, so one
 * package can't fail another's contracts. What goes wrong with one — not
 * found, not loaded, throwing, returning something that isn't an Output — is
 * an error on its package's blueprint.yaml.
 *
 * Core's validators get the documents as validate has them. One that
 * throws, or returns something that isn't an Output, is a bug in core, and
 * throws.
 */

import { createRequire } from 'module';
import { existsSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';
import { locate } from '../packages.js';
import { readPackageJson } from '../read-package.js';
import { toDoc } from '../doc.js';
import { definitionCheck, describeFailure } from './definitions.js';
import { duplicateRoutes } from './route-validator.js';
import { duplicateResources } from './resource-validator.js';
import { duplicateChannels } from './channel-validator.js';
import { duplicateOperationIds } from './operation-id-validator.js';
import { polymorphicReferenceErrors } from './polymorphic-validator.js';
import { duplicateDomainIds } from './domain-id-validator.js';
import { duplicateUrls } from './url-validator.js';

const require = createRequire(import.meta.url);

/** Core's own validators. */
const CORE = [
  duplicateRoutes,
  duplicateResources,
  duplicateChannels,
  duplicateOperationIds,
  polymorphicReferenceErrors,
  duplicateDomainIds,
  duplicateUrls,
];

/**
 * What's wrong with a validator's output, or null when it's an Output.
 *
 * @param {*} output
 * @param {object} definitions - defs/validators.yaml, as the set has it
 * @returns {string|null}
 */
function outputProblem(output, definitions) {
  if (typeof output?.then === 'function') return 'returned a promise. A validator returns its findings, synchronously.';
  const check = definitionCheck(definitions, 'Output');
  if (!check(output)) return `returned something that isn't a list of findings: ${describeFailure(check.errors)} (against validators.yaml#/$defs/Output).`;
  return null;
}

/**
 * The folder of the package a blueprint.yaml belongs to: its own folder when
 * that's the package, as in a set read from source, or else the package
 * installed where Node would find it from there, as for a build.
 */
function packageDir(doc) {
  const own = dirname(doc.path);
  if (readPackageJson(own)?.name === doc.package) return own;
  return locate(doc.package, own);
}

/** A document for a package's validator: a Doc, as core's own code has it, but its own copy. */
function documentOf(doc) {
  const { path, relativePath, url, package: packageName, domain, type, content } = doc;
  return toDoc(structuredClone({ path, relativePath, url, package: packageName, domain, type, content }));
}

/** One package's validators, loaded: each its listed path and function, or the finding saying why it can't run. */
function loadValidators(doc) {
  const problem = (rule, message) => ({ problem: { rule, message, path: doc.path } });

  if (!doc.package) {
    return [problem('validator-without-package', 'This blueprint.yaml lists validators, but its folder has no package.json with a name. A validator\'s findings are reported under its package\'s name; give the folder a package.json.')];
  }
  const dir = packageDir(doc);
  if (!dir) {
    return [problem('validator-package-not-installed', `${doc.package} lists validators, but isn't installed where this is validated, so they can't run. Install it, or validate where it's installed.`)];
  }

  return doc.content.validators.map((listed) => {
    const file = resolve(dir, listed);
    const inside = relative(dir, file);
    if (inside.startsWith('..') || isAbsolute(inside)) {
      return problem('validator-outside-package', `validators lists ${listed}, which is outside ${doc.package}.`);
    }
    if (!existsSync(file)) {
      return problem('validator-not-found', `${doc.package} lists the validator ${listed}, which isn't in the package at ${file}.`);
    }
    let validator;
    try {
      validator = require(file).default;
    } catch (err) {
      return problem('validator-not-loaded', `${doc.package}'s validator ${listed} couldn't be loaded: ${err.message}`);
    }
    if (typeof validator !== 'function') {
      return problem('validator-not-a-function', `${doc.package}'s validator ${listed} has no default export that's a function. Export one that takes the contract set and returns what it found.`);
    }
    return { listed, validator };
  });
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

  for (const validator of CORE) {
    const output = validator({ docs });
    const problem = outputProblem(output, definitions);
    if (problem) throw new Error(`Core's ${validator.name} ${problem}`);
    for (const finding of output) {
      if (!byPath.has(finding.path.split('#')[0])) {
        throw new Error(`Core's ${validator.name} reported ${finding.rule} on ${finding.path}, which isn't a document in the set.`);
      }
      add(finding);
    }
  }

  const declaring = docs.filter((doc) => doc.type === 'package' && Array.isArray(doc.content?.validators));
  if (declaring.length === 0) return { errors, warnings };

  const byUrl = new Map([
    ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, doc]),
    ...docs.filter((doc) => doc.url).map((doc) => [doc.url, doc]),
  ]);

  for (const doc of declaring) {
    for (const { problem, listed, validator } of loadValidators(doc)) {
      if (problem) { add(problem); continue; }
      const fail = (rule, message) => add({ rule, message, path: doc.path });

      let output;
      try {
        output = validator({ docs: docs.map(documentOf) });
      } catch (err) {
        fail('validator-threw', `${doc.package}'s validator ${listed} threw: ${err.message}`);
        continue;
      }
      const problemWithOutput = outputProblem(output, definitions);
      if (problemWithOutput) {
        fail(typeof output?.then === 'function' ? 'validator-not-synchronous' : 'validator-output-invalid', `${doc.package}'s validator ${listed} ${problemWithOutput}`);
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
