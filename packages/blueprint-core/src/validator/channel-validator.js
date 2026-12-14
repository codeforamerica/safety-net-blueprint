/**
 * Event types two hand-written AsyncAPI documents both declare.
 *
 * An event type has one source. Most are generated from the contracts, into
 * the events document beside each API, and a hand-written channel for one of
 * those is its own error (channel-generated). The few written by hand, for an
 * event no resource backs yet, can still be written twice, in two files or two
 * packages, which would leave what the event carries to load order. A channel
 * that refers to another with $ref describes nothing a second time.
 *
 * A document with servers of its own is reached over a connection, such as a
 * WebSocket, and its channels are that API's addresses, not event types.
 */

import { eventsAsyncapis } from '../generate.js';

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateChannels({ docs }) {
  // The events documents the build generates, whose channels are generated,
  // not written by hand.
  let generatedDocs = new Set();
  try {
    generatedDocs = new Set(eventsAsyncapis(docs.filter((d) => d.relativePath !== null)).map((d) => d.relativePath));
  } catch {
    // The set does not generate; that is reported where it fails.
  }
  // event type → the documents declaring it, each once
  const declared = new Map();
  for (const doc of docs) {
    if (doc.type !== 'asyncapi' || generatedDocs.has(doc.relativePath) || doc.content?.servers) continue;
    for (const [key, channel] of Object.entries(doc.content?.channels ?? {})) {
      if (!channel || channel.$ref) continue;
      const type = channel.address ?? key;
      if (!declared.has(type)) declared.set(type, new Map());
      declared.get(type).set(doc.path, doc.relativePath ?? doc.path);
    }
  }

  const findings = [];
  for (const [type, declaring] of declared) {
    if (declaring.size < 2) continue;
    const files = [...declaring.values()];
    const message = `${type} is declared by ${files.join(' and ')}. An event type has one source: declare it in one, and refer to it from the other with $ref.`;
    for (const docPath of declaring.keys()) {
      findings.push({ rule: 'duplicate-channel', message, path: docPath });
    }
  }
  return findings;
}
