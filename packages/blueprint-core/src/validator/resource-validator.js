/**
 * Resources two documents of one context both name.
 *
 * A context can span files, and packages, but a resource's name means one
 * thing in it: a state machine finds the resource it governs by its context
 * and name, and the build names the resource's events for them
 * (`intake.application.created`). Two documents serving a resource of the same
 * name would leave which one a machine governs, and whose events are whose, to
 * load order.
 */

import { isDeprecated } from '../contract-types.js';

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateResources({ docs }) {
  // context → resource name → the documents serving it, each once
  const byContext = new Map();
  for (const doc of docs) {
    if (doc.type !== 'openapi' || doc.adapter || !doc.domain || isDeprecated(doc.content)) continue;
    let resources = [];
    try { resources = doc.model().resources; } catch { continue; }
    for (const { name } of resources) {
      if (!name) continue;
      if (!byContext.has(doc.domain)) byContext.set(doc.domain, new Map());
      const byName = byContext.get(doc.domain);
      if (!byName.has(name)) byName.set(name, new Map());
      byName.get(name).set(doc.path, doc.relativePath ?? doc.path);
    }
  }

  const findings = [];
  for (const [context, byName] of byContext) {
    for (const [name, serving] of byName) {
      if (serving.size < 2) continue;
      const message = `${context} has two ${name} resources: ${[...serving.values()].join(' and ')}. `
        + 'A context\'s resources need distinct names: rename one, or move it to a context of its own.';
      for (const docPath of serving.keys()) {
        findings.push({ rule: 'duplicate-resource', message, path: docPath });
      }
    }
  }
  return findings;
}
