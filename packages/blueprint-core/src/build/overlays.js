/**
 * Apply OpenAPI Overlay documents across a contract set.
 *
 * Action application itself lives in overlay/overlay-resolver.js, which
 * implements the Overlay Specification for one document. This pass is the
 * dispatcher: it works out which documents each action targets and applies the
 * action to each of them.
 */

import { applyOverlay } from '../overlay/overlay-resolver.js';
import { resolveActionTargets, overlayTargetErrors, changesPackage } from './targets.js';

import { isAuthored } from '../contract-types.js';
import { exampleErrorsIn } from '../validator/example-validator.js';
import { load } from '../load.browser.js';

/**
 * @param {import('../../types.js').Doc[]} docs
 * @param {object[]} overlays - Overlay documents, applied in order
 * @param {{ packages?: boolean }} [options] - `packages`: the overlays change
 *   packages' blueprint.yaml, each extending one, rather than contracts
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 * @throws {Error} When an action applies to no document, or to several without
 *   saying which, or can't be applied to one, such as an `add` of a key that's
 *   already there, or an overlay names what it changes in a way overlays don't
 *   take, or one changes a package's blueprint.yaml where it can't
 */
export function applyOverlays(docs, overlays, { packages = false } = {}) {
  const warnings = [];
  const applied = [];
  const errors = [];

  // A package's blueprint.yaml is changed only while the build loads, before
  // any generator reads it, and only by the set's own overlays (build.js).
  if (!packages) {
    for (const overlay of overlays.filter((o) => changesPackage(o, docs))) {
      errors.push(`${overlay.info?.title ?? 'An overlay'} changes ${overlay.extends}, a package's blueprint.yaml, which only the set's own overlays can, while the build loads, before any generator runs.`);
    }
  }

  const resolved = overlays.reduce(
    (set, overlay) => {
      const result = applyOne(set, overlay, packages);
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

  // A set may change a schema a package's examples use, such as narrowing a
  // field to the values it uses; the examples then have to change with it, or
  // they document something the set doesn't accept. One that matched its
  // schema before the overlays and doesn't after is the overlays' to fix.
  if (overlays.length) {
    const before = exampleErrorsIn(docs);
    const broken = [...exampleErrorsIn(resolved)].filter(([key]) => !before.has(key));
    if (broken.length) {
      const lines = broken.map(([key, messages]) => {
        const [file, example] = key.split('#');
        const changedBy = [...new Set(applied.filter((entry) => entry.endsWith(` -> ${file}`)).map((entry) => entry.slice(0, entry.lastIndexOf(' -> '))))];
        return `${example} in ${file} no longer matches its schema as the overlays change it: ${messages.map((m) => m.replace(`Example '${example}'`, '').replace(/^: /, '')).join('; ')}` +
          (changedBy.length ? ` (changed by: ${changedBy.join(', ')})` : '');
      });
      throw new Error(
        `The overlays leave examples that don't match their schemas. Change each example with an overlay too, so it uses values the set accepts:\n  - ${lines.join('\n  - ')}`,
      );
    }
  }
  return { docs: resolved, warnings, applied };
}

/**
 * Apply every action of one overlay to the documents it targets.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @param {object} overlay
 * @param {boolean} packages - It changes a package's blueprint.yaml
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
function applyOne(docs, overlay, packages) {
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
    const { targets, warnings: targetWarnings, errors: targetErrors } = resolveActionTargets(action, current, overlay, { packages });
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
      return load({ ...doc, content: result });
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
