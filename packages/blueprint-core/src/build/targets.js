/**
 * Work out which documents an overlay action applies to.
 *
 * An action names a JSONPath target but not a file. Resolution finds every
 * document where that path exists, then narrows by what the overlay itself
 * names, if anything:
 *
 *   extends    the one document the overlay changes, as the OpenAPI Overlay
 *              Specification defines it: a file's URL, matched against the
 *              document's URL or its $id, so any package's file is named
 *              without knowing where the build puts it, or a relative path.
 *              For files no context owns, such as the framework's shared
 *              schemas and components.
 *   x-domain   the context the overlay changes, an extension of ours: the one
 *              document in that context where the path exists. Naming the
 *              context rather than a file keeps an overlay working however a
 *              package lays out its files.
 *
 * A package's blueprint.yaml is changed only by an overlay that extends it,
 * which the build applies while loading, before any generator reads it
 * (build.js); every other overlay changes contracts, never a blueprint.yaml
 * or another overlay.
 *
 * With neither, the action applies to the one document in the set where its
 * path exists. An action that resolves to no document, or to several, is an
 * error saying why: patching an arbitrary one of several would be worse than
 * not patching at all, and an action that stops applying, because a package
 * added a document with the same path, must not pass with only a warning.
 */

import { checkPathExists, formatPath, parsePath } from '../overlay/overlay-resolver.js';
import { extractDomain } from '../contract-types.js';
import { docIn, FRAMEWORK } from '../manifest.js';

/** The context a document declares. */
const domainOf = (doc) => doc.domain ?? extractDomain(doc.content);

const OLD_FRAMEWORK_FOLDER = 'base/';

/** Action keys that named a file before overlays named their own, and what to write instead. */
const REMOVED = {
  file: 'name the one file the overlay changes with extends: URL on the overlay, or its context with x-domain: NAME',
  files: 'name the one file the overlay changes with extends: URL on the overlay, or its context with x-domain: NAME; an overlay that changes several files is several overlays',
  'target-api': 'name the context with x-domain: NAME on the overlay; the path tells its documents apart',
  'target-version': 'name the context with x-domain: NAME on the overlay; the path tells its documents apart',
};

/**
 * Whether an overlay changes a package's blueprint.yaml: it extends one.
 *
 * @param {object} overlay
 * @param {import('../../types.js').Doc[]} docs
 * @returns {boolean}
 */
export function changesPackage(overlay, docs) {
  return typeof overlay?.extends === 'string' && docs.some((doc) => doc.type === 'package' && doc.relativePath === overlay.extends);
}

/**
 * What's wrong with how an overlay names what it changes, before any action
 * is applied.
 *
 * @param {object} overlay
 * @param {import('../../types.js').Doc[]} docs
 * @returns {string[]} Errors
 */
export function overlayTargetErrors(overlay, docs) {
  const title = overlay?.info?.title ?? 'An overlay';
  const errors = [];
  if (overlay?.extends !== undefined && overlay?.['x-domain'] !== undefined) {
    errors.push(`${title} has both extends and x-domain. Name one file with extends, or one context with x-domain.`);
  }
  const domain = overlay?.['x-domain'];
  if (domain !== undefined && !docs.some((doc) => domainOf(doc) === domain)) {
    errors.push(`${title} has x-domain: ${domain}, which no document in the set declares.`);
  }
  for (const action of overlay?.actions ?? []) {
    for (const [key, instead] of Object.entries(REMOVED)) {
      if (action && key in action) errors.push(`${title}: an action has ${key}, which overlays no longer take; ${instead} (action: "${action.description || action.target}")`);
    }
  }
  return errors;
}

/**
 * @param {object} action
 * @param {import('../../types.js').Doc[]} docs
 * @param {object} [overlay] - The overlay the action is in, which may name
 *   the file it changes (`extends`) or its context (`x-domain`)
 * @param {{ packages?: boolean }} [options] - `packages`: the action changes
 *   a package's blueprint.yaml, not a contract
 * @returns {{ targets: import('../../types.js').Doc[], warnings: string[], errors: string[] }}
 */
export function resolveActionTargets(action, docs, overlay = {}, { packages = false } = {}) {
  if (!action?.target) return { targets: [], warnings: [], errors: [] };

  const description = action.description || action.target;
  const eligible = docs.filter((doc) => (doc.type === 'package') === packages);
  let candidates = docsContaining(eligible, checkTargetFor(action));
  // An append creates the list it adds to when it isn't there yet, so where
  // no document has the list, the documents with the field that holds it.
  if (candidates.length === 0 && action.append !== undefined) candidates = docsContaining(eligible, parentOf(action.target));

  if (overlay.extends !== undefined) {
    return matchExtends(overlay.extends, candidates, action.target, description);
  }

  const domain = overlay['x-domain'];
  const inScope = domain === undefined ? candidates : candidates.filter((doc) => domainOf(doc) === domain);
  return matchOne(action.target, inScope, domain, description);
}

/**
 * The path that must already exist for an action to apply.
 *
 * An `add` creates its final segment, so the parent is what has to be there.
 *
 * @param {object} action
 * @returns {string}
 */
function checkTargetFor(action) {
  return action.add === undefined ? action.target : parentOf(action.target);
}

/**
 * The path holding a target's final segment.
 *
 * @param {string} target
 * @returns {string}
 */
function parentOf(target) {
  const tokens = parsePath(target);
  if (tokens.length === 0) return target;
  // A top-level key's parent is the whole document, `$`.
  if (tokens.length === 1) return '$';

  return formatPath(tokens.slice(0, -1));
}

/**
 * @param {import('../../types.js').Doc[]} docs
 * @param {string} checkTarget
 * @returns {import('../../types.js').Doc[]}
 */
function docsContaining(docs, checkTarget) {
  // An overlay changes contracts, never another overlay. An overlay a package
  // or generator brings stays in the set, and has an `info` like the
  // contracts it changes, so it would otherwise be a target too.
  const contracts = docs.filter((doc) => doc.type !== 'overlay');
  // `$` is the whole document, which every document has.
  if (parsePath(checkTarget).length === 0) return contracts.filter((doc) => doc.content && typeof doc.content === 'object' && !Array.isArray(doc.content));
  return contracts.filter((doc) => checkPathExists(doc.content, checkTarget).fullPathExists);
}

/**
 * The document an overlay's `extends` names, when the action's path is in it.
 *
 * @param {string} named - A URL, or a relative path
 * @param {import('../../types.js').Doc[]} candidates
 * @param {string} target
 * @param {string} description
 * @returns {{ targets: import('../../types.js').Doc[], warnings: string[], errors: string[] }}
 */
function matchExtends(named, candidates, target, description) {
  const warnings = [];
  // The framework's files were at base/ in a set before they were a
  // package. The same file is the framework's at that path within it.
  const old = named.startsWith(OLD_FRAMEWORK_FOLDER) ? docIn(candidates, FRAMEWORK, named.slice(OLD_FRAMEWORK_FOLDER.length)) : undefined;
  if (old?.url) {
    warnings.push(`${named} names a framework file by its old path; name it by its URL, ${old.url} (action: "${description}")`);
  }
  const doc = old
    ?? (named.startsWith('https://')
      ? candidates.find((c) => c.url === named || c.content?.$id === named)
      : candidates.find((c) => c.relativePath === named));

  if (!doc) {
    return { targets: [], warnings, errors: [`Target ${target} does not exist in ${named}, which the overlay extends (action: "${description}")`] };
  }
  return { targets: [doc], warnings, errors: [] };
}

/**
 * The one document, in the overlay's context if it names one, where the
 * action's path exists.
 *
 * @param {string} target
 * @param {import('../../types.js').Doc[]} candidates
 * @param {string|undefined} domain - The overlay's x-domain
 * @param {string} description
 * @returns {{ targets: import('../../types.js').Doc[], warnings: string[], errors: string[] }}
 */
function matchOne(target, candidates, domain, description) {
  if (candidates.length === 1) return { targets: candidates, warnings: [], errors: [] };

  const where = domain === undefined ? 'any file' : `any file of ${domain}`;
  if (candidates.length === 0) {
    return { targets: [], warnings: [], errors: [`Target ${target} does not exist in ${where} (action: "${description}")`] };
  }

  const names = candidates.map((doc) => doc.relativePath ?? doc.path).join(', ');
  return {
    targets: [],
    warnings: [],
    errors: [
      `Target ${target} exists in ${candidates.length} files (${names}). ` +
        (domain === undefined
          ? 'Name the context the overlay changes with x-domain, or the one file with extends'
          : 'Name the one file the overlay changes with extends, or narrow the path') +
        ` (action: "${description}")`,
    ],
  };
}
