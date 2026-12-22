/**
 * The calls between domains a contract set makes, as the context map draws
 * them: each state machine's `call:` steps, by the domain of the operation
 * each one names.
 */

import { extract } from '@codeforamerica/blueprint-core';
import { stateMachinesOf } from './events.js';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * The operation a `call:` names, and the domain it's in: by operationId,
 * written alone or as `operationId:`, or by `METHOD: path`, whose first
 * segment is the domain.
 *
 * @param {string|object} call - A step's `call:`
 * @param {Object<string, { domain: string|null }[]>} byId - extract(docs, 'operations').byId
 * @returns {{ name: string, domain: string }|null}
 */
function calledOperation(call, byId) {
  const id = typeof call === 'string' ? call : call?.operationId;
  if (typeof id === 'string') {
    const domain = byId[id]?.[0]?.domain;
    return domain ? { name: id, domain } : null;
  }
  const method = METHODS.find((m) => typeof call?.[m] === 'string');
  if (!method) return null;
  const domain = call[method].replace(/^\//, '').split('/')[0];
  return domain && !domain.startsWith('$') ? { name: `${method} ${call[method]}`, domain } : null;
}

/**
 * Each operation one domain's state machines call in another, with the
 * domains that call it.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {{ call: string, domain: string, callers: string[] }[]}
 */
export function callFlows(docs) {
  const byId = extract(docs, 'operations')?.byId ?? {};
  const calls = new Map();
  for (const doc of stateMachinesOf(docs)) {
    const caller = doc.content.domain;
    const walk = (node) => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      if (node.call !== undefined) {
        const called = calledOperation(node.call, byId);
        if (called && called.domain !== caller) {
          const key = `${called.domain} ${called.name}`;
          if (!calls.has(key)) calls.set(key, { call: called.name, domain: called.domain, callers: new Set() });
          calls.get(key).callers.add(caller);
        }
      }
      for (const value of Object.values(node)) walk(value);
    };
    walk(doc.content.machines);
  }
  return [...calls.values()].map((entry) => ({ ...entry, callers: [...entry.callers].sort() }));
}
