/**
 * playground/build.js
 *
 * Builds the playground into <contentDir>/playground/: a page for each
 * moment the explorer's settings turn on, where a designer tries a capability
 * as it's used. The first is a conversation (conversation.js).
 *
 *   playground:
 *     moments:
 *       conversation:
 *         title: A conversation        # optional, as the site calls it
 *         description: ...             # optional
 *         spoken: <profile id>         # a profile the site's routing transcribes
 *         typed: <profile id>          # a profile with no service
 *         sample: samples/talk.m4a     # optional audio, relative to blueprint.yaml
 *
 * A moment runs the mock in the page, as the Scenarios page does, on the
 * contracts as released for the environment picked in the page's header,
 * with its routing and sign-in, so an adapter the routing names, such as
 * Whisper, does the work. Sample data it shows, such as example profiles, is
 * the build's, from its overlays.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, extname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { breadcrumb } from '../lib/html.js';
import { toursIn } from '../try-it/build.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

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

/** The operations the conversation calls. Where each one is served comes from the contracts. */
const OPERATIONS = [
  'createSession', 'getSession', 'startSession', 'pauseSession',
  'resumeSession', 'stopSession', 'createTranscript', 'getTranscript', 'listTranscriptEntries',
  'addTranscriptEntry', 'pauseTranscript', 'resumeTranscript', 'closeTranscript', 'getTranscriptionProfile',
  'updateTranscriptionProfile', 'listEvents',
];

/** The path an API's paths are served under: its server's, which the build gives it. */
const servedBase = (doc) => doc.model.servers[0]?.base ?? '';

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
 * when the example has none. The page sets the profile, the client and when
 * it started.
 */
function startingBody(doc, operation) {
  const json = operation.requestBody?.content?.['application/json'];
  const example = json?.example ?? local(doc, Object.values(json?.examples ?? {})[0])?.value ?? {};
  const model = example.model ?? propertyExample(doc, json?.schema, 'model');
  return { ...example, ...(model !== undefined ? { model } : {}) };
}

/** The operations the conversation creates with, whose bodies start from the contracts' examples. */
const CREATES = ['createSession', 'createTranscript'];

/**
 * Where each operation the conversation calls is served, by operationId: its
 * method and its path with the server's base path, such as
 * `/transcription/transcripts/{transcriptId}/entries`. A create also has the
 * body its request starts from (`start`).
 */
export function conversationOperations(docs) {
  const found = {};
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        const operation = item?.[method];
        const id = operation?.operationId;
        if (!OPERATIONS.includes(id)) continue;
        found[id] = { method: method.toUpperCase(), path: servedBase(doc) + path, domain: doc.domain ?? null };
        if (CREATES.includes(id)) found[id].start = startingBody(doc, operation);
      }
    }
  }
  const missing = OPERATIONS.filter((id) => !found[id]);
  if (missing.length) throw new Error(`Playground: the contracts have no ${missing.join(', ')}, which the conversation calls.`);
  return found;
}

/**
 * The context the conversation is part of: the one the document of the
 * operation that creates a transcript declares, such as `transcription`.
 * Null when it declares none.
 */
export function conversationDomain(docs) {
  return conversationOperations(docs).createTranscript.domain;
}

/** Who can say a line: the values of the transcript entry's speaker. */
function speakersOf(docs) {
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const values = doc.content?.components?.schemas?.Speaker?.enum;
    if (Array.isArray(values)) return values;
  }
  return [];
}

/** The transcription services the contracts' registry lists, by name, with what each is. */
function transcriptionServices(docs) {
  // The framework's registry and any a set adds, which combine.
  return docs.filter((doc) => doc.type === 'registry' && doc.content?.type === 'transcription-services')
    .flatMap((registry) => Object.entries(registry.content?.entries ?? {}))
    .map(([name, entry]) => ({ name, description: String(entry?.description ?? '').trim() }));
}

/** The profiles the set's profile catalog lists. */
const profilesIn = (docs) => docs.find((doc) => Array.isArray(doc.content?.profiles?.entries))?.content.profiles.entries ?? [];

/** What the page's menus offer: every profile's service and language. */
function profileChoices(docs) {
  const entries = profilesIn(docs);
  return {
    providers: [...new Set(entries.map((entry) => entry.provider).filter((provider) => provider && provider !== 'none'))],
    languages: [...new Set(entries.flatMap((entry) => entry.languages ?? []))],
  };
}

/**
 * What people call things, from the set's annotations: each action's `label`
 * (operations: `{object}.{action}`, the object in lower case), for the actions
 * its state machine has, and the `label` of each of the speaker field's values
 * (schema: `transcriptEntry.speaker.{value}`). Missing ones fall back in the
 * page.
 */
function conversationLabels(docs) {
  const annotations = docs.filter((doc) => doc.type === 'annotations');
  const label = (section, key) => annotations.map((doc) => doc.content?.[section]?.[key]?.label).find(Boolean);
  const operation = (key) => label('operations', key);
  const actions = (object) => Object.fromEntries((machineOf(docs, object)?.actions ?? [])
    .map(({ id }) => [id, operation(`${object.toLowerCase()}.${id}`)]).filter(([, label]) => label));
  return {
    session: actions('Session'),
    transcript: actions('Transcript'),
    speakers: Object.fromEntries(speakersOf(docs).map((value) => [value, label('schema', `transcriptEntry.speaker.${value}`)]).filter(([, said]) => said)),
  };
}

/** The operationIds a scenario's steps call. */
const operationsOf = (doc) => new Set(JSON.stringify(doc.content ?? {}).match(/\$sourceDescriptions\.[\w-]+\.(\w+)/g)
  ?.map((ref) => ref.split('.').pop()) ?? []);

/**
 * The scenarios that show a conversation step by step: the conversation's
 * context's own (x-domain) that start a session, for spoken; and those that
 * create a transcript with no session, for typed.
 */
function conversationScenarios(docs) {
  const domain = conversationDomain(docs);
  const tours = new Map(toursIn(docs).map((tour) => [tour.path, tour]));
  const link = (doc) => ({ href: `../scenarios/index.html#tour=${encodeURIComponent(doc.relativePath)}`, title: tours.get(doc.relativePath).title });
  const scenarios = docs.filter((doc) => doc.type === 'arazzo' && tours.has(doc.relativePath)
    && domain && doc.content?.info?.['x-domain'] === domain);
  return {
    spoken: scenarios.filter((doc) => operationsOf(doc).has('createSession')).map(link),
    typed: scenarios.filter((doc) => { const ops = operationsOf(doc); return ops.has('createTranscript') && !ops.has('createSession'); }).map(link),
  };
}

/** The profile ids the contracts' sample records and config have. */
function profileIds(docs) {
  return new Set(JSON.stringify(docs.map((doc) => doc.content)).match(/"id":\s*"([0-9a-f-]{36})"/g)?.map((m) => m.match(/[0-9a-f-]{36}/)[0]) ?? []);
}

const AUDIO = { '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.webm': 'audio/webm' };

/**
 * The site's sample conversation, as sample.js: the audio as a data URL in
 * a classic script, since a page opened from disk can't fetch a file beside
 * it. The page loads it only when someone picks the sample.
 */
function writeSample(configDir, sample, outputDir) {
  const from = resolve(configDir, sample);
  const type = AUDIO[extname(from).toLowerCase()];
  if (!existsSync(from)) throw new Error(`Playground: the sample ${sample} isn't there (${from}).`);
  if (!type) throw new Error(`Playground: the sample ${sample} isn't audio the page can play (${Object.keys(AUDIO).join(', ')}).`);
  const url = `data:${type};base64,${readFileSync(from).toString('base64')}`;
  writeFileSync(join(outputDir, 'sample.js'), `globalThis.BlueprintPlaygroundSample = ${JSON.stringify(url)};\n`);
}

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object, configDir: string }} opts -
 *   docs: the build; config: the site's settings; configDir: the folder of
 *   the set's blueprint.yaml, which the files they name are relative to
 */
export function build({ contentDir, docs, config, configDir }) {
  const outputDir = join(contentDir, 'playground');
  rmSync(outputDir, { recursive: true, force: true });
  const moment = config.playground?.moments?.conversation;
  if (!moment) return;
  if (!existsSync(join(contentDir, 'mock', 'mock.js'))) {
    throw new Error('Playground: the mock is missing. Build it first (try-it/build-mock.js); siteFrom does.');
  }
  if (!moment.spoken && !moment.typed) {
    throw new Error('Playground: the conversation moment names no profile. Set spoken, typed or both in the explorer\'s settings.');
  }
  // What the page shows comes from the build: an environment's release
  // changes only addresses and how callers sign in.
  const known = profileIds(docs);
  for (const kind of ['spoken', 'typed']) {
    if (moment[kind] && !known.has(moment[kind])) {
      throw new Error(`Playground: the conversation's ${kind} profile ${moment[kind]} isn't in the contracts.`);
    }
  }

  const title = moment.title ?? 'A conversation';
  const pageConfig = JSON.stringify({
    title,
    description: moment.description ?? null,
    spoken: moment.spoken ?? null,
    typed: moment.typed ?? null,
    operations: conversationOperations(docs),
    speakers: speakersOf(docs),
    states: { session: stateDescriptions(docs, 'Session'), transcript: stateDescriptions(docs, 'Transcript') },
    scenarios: conversationScenarios(docs),
    services: transcriptionServices(docs),
    choices: profileChoices(docs),
    labels: conversationLabels(docs),
    sample: moment.sample ? 'sample.js' : null,
  });
  const crumbs = breadcrumb([{ label: 'Playground' }, { label: title }]);
  const page = readFileSync(join(__dirname, 'page.html'), 'utf8')
    .replace('<title>Playground</title>', () => `<title>${title.replace(/</g, '&lt;')} · Playground</title>`)
    .replace('<body>', () => `<body>\n${crumbs}`)
    // Its sample apps, which is one so far, the page it's on marked.
    .replace('<!-- playground menu -->', () => `<div class="pg-side-label">Playground</div><a href="conversation.html" aria-current="page">${title.replace(/</g, '&lt;')}</a>`)
    .replace('<script type="module">', () =>
      `<script type="application/json" id="page-config">${pageConfig.replace(/</g, '\\u003c')}</script>\n` +
      '<script src="../mock/mock.js"></script>\n<script type="module">');
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'conversation.html'), page);
  if (moment.sample) writeSample(configDir, moment.sample, outputDir);
  console.error(`Playground: ${title} → ${outputDir}`);
}
