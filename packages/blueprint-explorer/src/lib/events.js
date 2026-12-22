/**
 * The events of a contract set, as the event catalog and the context map
 * show them: each one's publisher from the AsyncAPI document that defines
 * it, and its subscribers from the state machines that listen for it.
 */

import { buildEventIndex } from '../contract-nav.js';

/**
 * Every event the AsyncAPI documents define a message for, once each, with
 * the domain whose document defines it and that document's example.
 */
export function eventsOf(asyncDocs) {
  const events = new Map();
  for (const doc of asyncDocs) {
    const content = doc.content ?? {};
    if (doc.protocols.length) continue;
    const domain = content.info?.['x-domain'] ?? doc.domain;
    for (const message of Object.values(content.components?.messages ?? {})) {
      const type = message?.name;
      if (!type || events.has(type)) continue;
      events.set(type, {
        type,
        domain,
        summary: message.summary ?? '',
        example: message.examples?.[0]?.payload ?? null,
        file: doc.relativePath,
      });
    }
  }
  return events;
}

/**
 * Each event, with the domain that publishes it and the other domains whose
 * state machines listen for it, as the context map draws its arrows.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {{ name: string, publisher: string, subscribers: string[], status: 'implemented' }[]}
 */
export function eventFlows(docs) {
  const { subscribers } = buildEventIndex(stateMachinesOf(docs));
  return [...eventsOf(docs.filter((doc) => doc.type === 'asyncapi')).values()].map(({ type, domain }) => ({
    name: type,
    publisher: domain,
    subscribers: [...new Set((subscribers[type] ?? []).map((sub) => sub.domain))].filter((sub) => sub !== domain).sort(),
    status: 'implemented',
  }));
}

/** The state machine documents, each with its domain and machines. */
export function stateMachinesOf(docs) {
  return docs.filter((doc) => doc.type === 'state-machine' && doc.content?.domain && Array.isArray(doc.content.machines));
}
