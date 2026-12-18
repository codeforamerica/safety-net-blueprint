/**
 * An operationId two documents of the set both declare.
 *
 * An operationId names an operation on its own, wherever a contract calls it:
 * a state machine's call, a Suggestion's proposed call, a routing entry. So it
 * is unique in the whole set, across APIs and packages, and two documents
 * declaring one would leave which one a call reaches to load order. Within one
 * document a repeat is already its own error (operation-id-repeated). The ids
 * the build generates are unique too: a receive operation is named for its
 * API as well as its event.
 */


/**
 * @param {{ docs: import('../types.js').Doc[], extracts: object }} input - The contract set and its extracts, as a validator reads them (defs/validators.yaml, Input)
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateOperationIds({ docs, extracts }) {
  const operations = extracts.operations;
  const pathOf = new Map(docs.map((doc) => [doc.relativePath, doc.path]));
  // id → the documents declaring it, each once
  const declared = new Map();
  for (const operation of operations?.all ?? []) {
    if (!operation.id) continue;
    if (!declared.has(operation.id)) declared.set(operation.id, new Set());
    declared.get(operation.id).add(operation.file);
  }

  const findings = [];
  for (const [id, files] of declared) {
    if (files.size < 2) continue;
    const message = `operationId "${id}" is declared by ${[...files].join(' and ')}. Give each operation its own; `
      + 'one in another package can be renamed with an overlay.';
    for (const file of files) {
      const docPath = pathOf.get(file) ?? file;
      findings.push({ rule: 'duplicate-operation-id', message, path: docPath });
    }
  }
  return findings;
}
