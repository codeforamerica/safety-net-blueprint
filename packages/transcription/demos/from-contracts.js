/**
 * What the conversation demo reads from the set's contracts: where each
 * operation it calls is, the body a create starts from, who can say a line,
 * what each state means, the transcription services and profiles the set
 * has, and what the set's annotations call things. A set's own overlays,
 * registries and config change what it shows.
 */

/** The operations the conversation calls, by operationId. */
const OPERATIONS = [
  'createSession', 'getSession', 'startSession', 'pauseSession',
  'resumeSession', 'stopSession', 'createTranscript', 'getTranscript', 'listTranscriptEntries',
  'addTranscriptEntry', 'pauseTranscript', 'resumeTranscript', 'closeTranscript', 'getTranscriptionProfile',
  'updateTranscriptionProfile', 'listEvents',
];

/** The operations the conversation creates with, whose bodies start from the contracts' examples. */
const CREATES = ['createSession', 'createTranscript'];

/** The state machine of an object, or null. */
function machineOf(docs, object) {
  for (const doc of docs.filter((d) => d.type === 'state-machine')) {
    const machine = (doc.content?.machines ?? []).find((m) => m?.object === object);
    if (machine) return machine;
  }
  return null;
}

/** Each state's description, by id, for the machine of an object. */
function stateDescriptions(docs, object) {
  const states = machineOf(docs, object)?.states ?? [];
  return Object.fromEntries(states.filter((s) => s?.id && s.description).map((s) => [s.id, s.description]));
}

/** A same-document `$ref`, followed; anything else as it is. */
const local = (doc, node) => (typeof node?.$ref === 'string' && node.$ref.startsWith('#/')
  ? node.$ref.slice(2).split('/').reduce((at, key) => at?.[key], doc.content) : node);

/** A property's own example in a schema, through same-document `$ref`s and `allOf`. */
function propertyExample(doc, schema, name, seen = new Set()) {
  const node = local(doc, schema);
  if (!node || typeof node !== 'object' || seen.has(node)) return undefined;
  seen.add(node);
  const own = local(doc, node.properties?.[name])?.example;
  if (own !== undefined) return own;
  for (const part of node.allOf ?? []) {
    const found = propertyExample(doc, part, name, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * The body a create's request starts from: its request example, or the
 * first of its examples, with a `model` from the schema's own example of it
 * when the example has none. The demo sets the profile, the client and when
 * it started.
 */
function startingBody(doc, operation) {
  const json = operation.requestBody?.content?.['application/json'];
  const example = json?.example ?? local(doc, Object.values(json?.examples ?? {})[0])?.value ?? {};
  const model = example.model ?? propertyExample(doc, json?.schema, 'model');
  return { ...example, ...(model !== undefined ? { model } : {}) };
}

/**
 * Where each operation the conversation calls is, by operationId: its method,
 * its path within its API, such as `/transcripts/{transcriptId}/entries`, and
 * the context whose API it's in. A create also has the body its request
 * starts from (`start`).
 *
 * @param {object[]} docs - The set's documents
 * @returns {Record<string, { method: string, path: string, domain: string|null, start?: object }>}
 */
export function conversationOperations(docs) {
  const found = {};
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        const operation = item?.[method];
        const id = operation?.operationId;
        if (!OPERATIONS.includes(id)) continue;
        found[id] = { method: method.toUpperCase(), path, domain: doc.domain ?? null };
        if (CREATES.includes(id)) found[id].start = startingBody(doc, operation);
      }
    }
  }
  const missing = OPERATIONS.filter((id) => !found[id]);
  if (missing.length) throw new Error(`The contracts have no ${missing.join(', ')}, which the conversation calls.`);
  return found;
}

/**
 * Who can say a line: the values of the transcript entry's speaker, as core
 * lists a schema's values in a document's model, whether the contract writes
 * them as an `enum` or a `oneOf` of `const`.
 */
export function speakersOf(docs) {
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const values = doc.model?.schemas?.['#/components/schemas/Speaker']?.values;
    if (values) return values.map(({ value }) => value);
  }
  return [];
}

/** The `label` the set's annotations give a key in one of their sections, if any does. */
const labelOf = (docs, section, key) => docs.filter((doc) => doc.type === 'annotations')
  .map((doc) => doc.content?.[section]?.[key]?.label).find(Boolean);

/**
 * The transcription services the contracts' registry lists, by name, with
 * what people call each: its annotation's `label` (registry:
 * `transcription-services.{name}`), when there is one.
 */
function transcriptionServices(docs) {
  // The package's registry and any a set adds, which combine.
  return docs.filter((doc) => doc.type === 'registry' && doc.content?.type === 'transcription-services')
    .flatMap((registry) => Object.entries(registry.content?.entries ?? {}))
    .map(([name]) => ({ name, label: labelOf(docs, 'registry', `transcription-services.${name}`) }));
}

/** The profiles the set's profile catalog lists. */
const profilesIn = (docs) => docs.find((doc) => Array.isArray(doc.content?.profiles?.entries))?.content.profiles.entries ?? [];

/** What the demo's menus offer: every profile's service and language. */
function profileChoices(docs) {
  const entries = profilesIn(docs);
  return {
    providers: [...new Set(entries.map((entry) => entry.provider).filter((provider) => provider && provider !== 'none'))],
    languages: [...new Set(entries.flatMap((entry) => entry.languages ?? []))],
  };
}

/**
 * The profiles a conversation runs under, when the settings name none: for
 * spoken, the first profile with a transcription service; for typed, the
 * first with none.
 */
function defaultProfiles(docs) {
  const entries = profilesIn(docs);
  return {
    spoken: entries.find((entry) => entry.provider && entry.provider !== 'none')?.id ?? null,
    typed: entries.find((entry) => entry.provider === 'none')?.id ?? null,
  };
}

/**
 * What people call things, from the set's annotations: each action's `label`
 * (operations: `{object}.{action}`, the object in lower case), for the actions
 * its state machine has, and the `label` of each of the speaker field's values
 * (schema: `transcriptEntry.speaker.{value}`). Missing ones fall back in the
 * demo.
 */
function conversationLabels(docs) {
  const actions = (object) => Object.fromEntries((machineOf(docs, object)?.actions ?? [])
    .map(({ id }) => [id, labelOf(docs, 'operations', `${object.toLowerCase()}.${id}`)]).filter(([, said]) => said));
  return {
    session: actions('Session'),
    transcript: actions('Transcript'),
    speakers: Object.fromEntries(speakersOf(docs).map((value) => [value, labelOf(docs, 'schema', `transcriptEntry.speaker.${value}`)]).filter(([, said]) => said)),
  };
}

/**
 * Everything the conversation takes from the set's contracts.
 *
 * @param {object[]} docs - The set's documents
 */
export function fromContracts(docs) {
  return {
    operations: conversationOperations(docs),
    speakers: speakersOf(docs),
    states: { session: stateDescriptions(docs, 'Session'), transcript: stateDescriptions(docs, 'Transcript') },
    services: transcriptionServices(docs),
    choices: profileChoices(docs),
    profiles: defaultProfiles(docs),
    labels: conversationLabels(docs),
  };
}
