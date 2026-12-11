/**
 * Apply OpenAPI Overlay documents across a contract set.
 *
 * Action application itself lives in overlay/overlay-resolver.js, which
 * implements the Overlay Specification for one document. This pass is the
 * dispatcher: it works out which documents each action targets and applies the
 * action to each of them.
 */

import { applyOverlay } from '../overlay/overlay-resolver.js';
import { resolveActionTargets, overlayTargetErrors } from './targets.js';

import { isAuthored } from '../contract-types.js';

/**
 * @param {import('../../types.js').Doc[]} docs
 * @param {object[]} overlays - Overlay documents, applied in order
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 * @throws {Error} When an action applies to no document, or to several without
 *   saying which, or can't be applied to one, such as an `add` of a key that's
 *   already there, or an overlay names what it changes in a way overlays don't take
 */
export function applyOverlays(docs, overlays) {
  const warnings = [];
  const applied = [];
  const errors = [];

  const resolved = overlays.reduce(
    (set, overlay) => {
      const result = applyOne(set, overlay);
      warnings.push(...result.warnings);
      applied.push(...result.applied);
      errors.push(...result.errors);
      return result.docs;
    },
    docs
  );

  // An action that applies to nothing, or can't tell which of several
  // documents it means, stops the build, every one listed.
  if (errors.length) throw new Error(`An overlay can't be applied:\n  - ${errors.join('\n  - ')}`);
  return { docs: resolved, warnings, applied };
}

/**
 * Apply every action of one overlay to the documents it targets.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @param {object} overlay
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
function applyOne(docs, overlay) {
  const warnings = [];
  const applied = [];
  const errors = [];

  if (!Array.isArray(overlay?.actions)) {
    return { docs, warnings, applied, errors };
  }

  const named = overlayTargetErrors(overlay, docs);
  if (named.length) return { docs, warnings, applied, errors: named };

  let current = docs;

  for (const action of overlay.actions) {
    const { targets, warnings: targetWarnings, errors: targetErrors } = resolveActionTargets(action, current, overlay);
    warnings.push(...targetWarnings);
    errors.push(...targetErrors);

    if (targets.length === 0) continue;

    current = current.map((doc) => {
      if (!targets.includes(doc)) return doc;

      if (Array.isArray(action.update) && isAuthored(doc.type)) {
        warnings.push(
          `"update:" on "${action.target}" in ${doc.relativePath ?? doc.path} replaces all ` +
          `baseline entries. Use "append:" to add items without removing baseline content. ` +
          `(action: "${describe(action)}")`
        );
      }

      // What can't be applied stops the build, as a missing target does.
      const { result, warnings: problems } = applyOverlay(doc.content, { actions: [action] }, { silent: true });
      errors.push(...problems.map((problem) => `${problem} in ${doc.relativePath ?? doc.path}`));
      applied.push(`${describe(action)} -> ${doc.relativePath ?? doc.path}`);
      return { ...doc, content: result };
    });
  }

  return { docs: current, warnings, applied, errors };
}

/**
 * @param {object} action
 * @returns {string}
 */
function describe(action) {
  return action.description || action.target;
}
