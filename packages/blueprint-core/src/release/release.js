/**
 * Release built contracts for one environment: the release step of the
 * Twelve-Factor App's build, release, run (https://12factor.net/build-release-run).
 *
 * `build` is the build, once, the same for every environment. This is the
 * rest, and it never builds again:
 *
 *   applyOverlays         the environment's overlay, as Kustomize applies an
 *                         environment's overlay to a base. It changes only how
 *                         callers sign in (base/components/security-schemes.yaml):
 *                         anything else it touches is refused, since what the
 *                         build generated from a document wouldn't follow it,
 *                         and so is an action that doesn't apply, such as one
 *                         whose file or target isn't there
 *   substituteVariables   the environment's values for every `${VAR}`, in every
 *                         document, generated ones included, from its env file
 *   requireSignIn         every domain API requires the schemes the release
 *                         has, worked out here once
 *
 * blueprint-release runs it on a build's folder; the explorer runs it in the
 * page on the build, when the reader picks an environment. Nothing here reads
 * a file: the caller passes the env file's text, so it runs in a browser as
 * in Node.
 */

import { applyOverlays } from '../build/overlays.js';
import { parseEnvFile, substituteVariables } from './variables.js';
import { requireSignIn, SHARED_PATH } from './security.js';

/**
 * @param {import('../../types.js').Doc[]} docs - A build: what build wrote
 * @param {object} [environment]
 * @param {object[]} [environment.overlays] - Its overlay, if it has one
 * @param {string} [environment.envFile] - Its env file's text: NAME=value lines
 * @param {Record<string,string|undefined>} [environment.env] - Values that override
 *   the env file's, for the names it declares, such as `process.env`
 * @returns {{ docs: import('../../types.js').Doc[], warnings: string[], applied: string[] }}
 * @throws {Error} When its overlay changes anything but how callers sign in, an
 *   action of it doesn't apply, or a `${VAR}` has no value
 */
export function release(docs, { overlays = [], envFile = '', env = {} } = {}) {
  const overlaid = applyOverlays(docs, overlays);
  // An action that doesn't apply leaves the build's sign-in in place, which
  // is never what an environment's overlay means.
  if (overlaid.warnings.length) {
    throw new Error(`The environment's overlay didn't apply: ${overlaid.warnings.join('; ')}. Fix its target or file.`);
  }
  refuseBeyondSignIn(docs, overlaid.docs);
  const filled = substituteVariables(overlaid.docs, parseEnvFile(envFile, env));
  // Written, the placeholder would reach what runs the release.
  if (filled.unresolved.length) {
    throw new Error(`No value for ${filled.unresolved.map((name) => '${' + name + '}').join(', ')}. Give it in the environment's env file.`);
  }
  const required = requireSignIn(filled.docs);
  return {
    docs: required.docs,
    warnings: required.warnings,
    applied: [...overlaid.applied, ...filled.applied, ...required.applied],
  };
}

/** Refuse an environment overlay that changed a document other than the sign-in schemes. */
function refuseBeyondSignIn(before, after) {
  const was = new Map(before.map((doc) => [doc.relativePath, doc]));
  const changed = after
    .filter((doc) => doc.relativePath !== SHARED_PATH)
    .filter((doc) => was.get(doc.relativePath) !== doc
      && JSON.stringify(was.get(doc.relativePath)?.content) !== JSON.stringify(doc.content))
    .map((doc) => doc.relativePath);
  if (changed.length) {
    throw new Error(
      `An environment's overlay changes only how callers sign in (${SHARED_PATH}), but this one changes ${changed.join(', ')}. ` +
      'Put that change in a build overlay, or a value that differs by environment in a ${VAR} the environment fills in.'
    );
  }
}
