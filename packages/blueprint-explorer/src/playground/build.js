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

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, extname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { buildSync } from 'esbuild';
import { breadcrumb } from '../lib/html.js';
import { toursIn } from '../try-it/build.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The context the conversation is part of: the one the API that creates a
 * transcript declares, such as `transcription`. Null when it declares none,
 * or the contracts have no such API.
 */
export function conversationDomain(docs) {
  const api = docs.find((doc) => doc.type === 'openapi'
    && Object.values(doc.content?.paths ?? {}).some((item) => item?.post?.operationId === 'createTranscript'));
  return api?.domain ?? null;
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
 * The model a spoken conversation asks its service for: the one the
 * contracts' example request to create a session gives, or the schema's own
 * example of it. Null when they give none.
 */
export function sessionModel(docs) {
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    for (const item of Object.values(doc.content?.paths ?? {})) {
      if (item?.post?.operationId !== 'createSession') continue;
      const json = item.post.requestBody?.content?.['application/json'];
      const example = json?.example ?? local(doc, Object.values(json?.examples ?? {})[0])?.value ?? {};
      return example.model ?? propertyExample(doc, json?.schema, 'model') ?? null;
    }
  }
  return null;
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
 * The packages' components and the set's clients, as components.js: a classic
 * script defining `BlueprintPlaygroundComponents`, since a page opened from
 * disk can't import a file beside it. It defines the components of each
 * package in the build that has them, its `./web-components` export, found where
 * the packages are installed; and its `provide(element, { baseOf, fetch,
 * headers })` points each context's client at its address in the page's mock
 * and provides them to the components inside the element. It gives the page
 * `errorEvent` too, the event a component fires when a call fails.
 *
 * @param {string} outputDir
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {string} clients - The set's TypeScript clients, with the fetch transport
 */
function writeComponents(outputDir, docs, clients) {
  const contexts = readdirSync(clients, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(clients, entry.name, 'client.gen.ts')))
    .map((entry) => entry.name);
  const installed = createRequire(join(process.cwd(), 'package.json'));
  const packages = [...new Set(docs.map((doc) => doc.package).filter(Boolean))].filter((name) => {
    try { installed.resolve(`${name}/web-components`); return true; } catch { return false; }
  });
  const path = (file) => JSON.stringify(file.replace(/\\/g, '/'));
  const entry = [
    "import { ContextProvider } from '@lit/context';",
    "import { clientsContext } from '@codeforamerica/blueprint-core/web-components';",
    // The event a component fires when a call fails, for the page to hear.
    "export { errorEvent } from '@codeforamerica/blueprint-core/web-components';",
    ...packages.map((name) => `import ${JSON.stringify(`${name}/web-components`)};`),
    ...contexts.flatMap((name, i) => [
      `import * as api${i} from ${path(join(clients, name, 'index.ts'))};`,
      `import { client as client${i} } from ${path(join(clients, name, 'client.gen.ts'))};`,
    ]),
    'export function provide(element, { baseOf, fetch, headers }) {',
    ...contexts.map((name, i) => `  client${i}.setConfig({ baseUrl: baseOf(${JSON.stringify(name)}), fetch, headers });`),
    `  return new ContextProvider(element, { context: clientsContext, initialValue: { ${contexts.map((name, i) => `${JSON.stringify(name)}: api${i}`).join(', ')} } });`,
    '}',
  ].join('\n');
  buildSync({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    format: 'iife',
    globalName: 'BlueprintPlaygroundComponents',
    outfile: join(outputDir, 'components.js'),
    // The clients import their dependencies, such as zod, from where they
    // were generated; these are installed where the set is.
    nodePaths: [join(process.cwd(), 'node_modules')],
    logLevel: 'error',
  });
}

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object, configDir: string }} opts -
 *   docs: the build; config: the site's settings; configDir: the folder of
 *   the set's blueprint.yaml, which the files they name are relative to;
 *   clients: the set's TypeScript clients, with the fetch transport
 */
export function build({ contentDir, docs, config, configDir, clients }) {
  const outputDir = join(contentDir, 'playground');
  rmSync(outputDir, { recursive: true, force: true });
  const moment = config.playground?.moments?.conversation;
  if (!moment) return;
  if (!existsSync(join(contentDir, 'mock', 'mock.js'))) {
    throw new Error('Playground: the mock is missing. Build it first (try-it/build-mock.js); siteFrom does.');
  }
  if (!clients) {
    throw new Error('Playground: the conversation\'s components call the set\'s TypeScript clients. Generate them with blueprint-generate-ts-clients --http-client=fetch, and give their folder with --clients.');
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
    model: sessionModel(docs),
    scenarios: conversationScenarios(docs),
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
      '<script src="../mock/mock.js"></script>\n<script src="components.js"></script>\n<script type="module">');
  mkdirSync(outputDir, { recursive: true });
  writeComponents(outputDir, docs, clients);
  writeFileSync(join(outputDir, 'conversation.html'), page);
  if (moment.sample) writeSample(configDir, moment.sample, outputDir);
  console.error(`Playground: ${title} → ${outputDir}`);
}
