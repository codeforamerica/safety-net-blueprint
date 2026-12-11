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

/**
 * @param {import('../types.js').Doc[]} docs
 * @param {Set<string>} generatedDocs - The documents the build generates (validate's eventIndex)
 * @returns {Map<string, object[]>} Errors, keyed by the path of the document each belongs to
 */
export function duplicateChannels(docs, generatedDocs = new Set()) {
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

  const errors = new Map();
  for (const [type, declaring] of declared) {
    if (declaring.size < 2) continue;
    const files = [...declaring.values()];
    const message = `${type} is declared by ${files.join(' and ')}. An event type has one source: declare it in one, and refer to it from the other with $ref.`;
    for (const docPath of declaring.keys()) {
      if (!errors.has(docPath)) errors.set(docPath, []);
      errors.get(docPath).push({ rule: 'duplicate-channel', message, path: docPath });
    }
  }
  return errors;
}
