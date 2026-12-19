/**
 * Build a contract set.
 *
 * Applies overlays, adds what the contracts generate, injects cross-file enum
 * values, gives emitted events their full types and compiles each ruleset's
 * graph, then validates the result
 * and, when it passes, runs installed packages' build:validate-phase generators.
 * Packages' build:load, build:overlay and build:core generators run at the
 * points they're named for, and what they add joins the set (generators.js).
 * This is the build, the same for every
 * environment; `release` (release/release.js) releases it for one
 * environment afterward, without building again: its overlay, its values for
 * the `${VAR}`s the build carried through as written, and the sign-in every
 * domain API requires. Nothing is written here — the caller decides where the result goes, which keeps every
 * pass pure and testable without a filesystem.
 *
 * Each pass has the same contract:
 *
 *     (docs, ...args) => { docs, warnings, applied }
 *
 * It returns a new document set rather than mutating the one it was given, so
 * the pipeline is a fold and any pass can be run, reordered or tested alone.
 * `applied` is what a verbose caller reports; core does not print.
 *
 * The build fills in and never takes an annotation away. An `x-` extension an
 * author wrote stays in the resolved document beside whatever a pass wrote
 * from it, such as the `enum` an `x-enum-source` names, so a reader of the
 * resolved set can still tell where something came from. The only things
 * removed are those an author asked to remove: an overlay's `remove`.
 */

import { applyOverlays } from './build/overlays.js';
import { changesPackage } from './build/targets.js';
import { injectEnumSources } from './build/enum-sources.js';
import { closeEmptyPolymorphicTypes } from './build/polymorphic-types.js';
import { expandEmitTypes } from './build/emits.js';
import { addServers } from './build/servers.js';
import { resolveRelationshipAnnotations } from './build/relationships.js';
import { buildManifest, manifestOf, urlFrom, folderIn, generatedFolder, generatorsFolder, distFolder, setSettings } from './manifest.js';
import { toDoc } from './doc.js';
import { refuseOverlayConfig } from './build/settings.js';
import { checkSettings } from './read-package.js';
import { generate, generatedOverlays, rulesApis, eventsAsyncapis } from './generate.js';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import yaml from 'js-yaml';
import { selectDocs } from './select.js';
import { schemasDir } from './paths.js';
import { runGenerators, addFromGenerators } from './generators.js';
import { validate } from './validate.js';

/**
 * Build a contract set: put it together (assemble), validate what that gives,
 * and, when it passes, run installed packages' build:validate-phase
 * generators, so a caller writes the result and nothing more. The CLI's build
 * is that caller; it knows nothing about phases or generators.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {object} [options] - As `assemble` takes them; `settings` defaults to
 *   the ones the set's own blueprint.yaml among the documents makes
 * @returns {import('../types.js').BuildResult}
 * @throws {Error} As `assemble` does, and when a generator fails (generators.js)
 */
export function build(docs, { settings = setSettings(docs), ...options } = {}) {
  const assembled = assemble(docs, { ...options, settings });
  // The assembled set, checked; then what generators of the build:validate
  // phase add, only when the check passes, since they read what it checked
  // and would otherwise make files from contracts known to be wrong.
  const validation = validate(assembled.docs);
  const passed = validation.results.every((result) => result.errors.length === 0);
  const files = [...assembled.files, ...(passed ? runGenerators(assembled.docs, 'build:validate', settings) : [])];
  return { ...assembled, validation, files };
}

/**
 * Put a contract set together: the passes below, with no checking. Internal:
 * `build` runs it and then validates; core's own tests of the passes call it
 * directly.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {object} [options]
 * @param {object} [options.settings] - The set's settings, as its blueprint.yaml
 *   makes them (build/settings.js): `{ events: { source }, relationships: { style }, ... }`
 * @param {object[]} [options.overlays] - The set's own overlays, applied in order,
 *   after the overlays of the contract packages it uses. Not the generated
 *   ones: the build generates those from the overlaid contracts.
 * @param {string[]} [options.domains] - Keep only these domains, with what they
 *   need to stand on their own (select.js). Adds to `capabilities`.
 * @param {string[]} [options.capabilities] - Keep only these capabilities, likewise
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[], manifest: object, files: object[] }}
 * @throws {Error} When a domain or capability is none the set declares
 * @throws {Error} When an `x-enum-source` names no values, listing every one that doesn't
 * @throws {Error} When a setting isn't one, or its value isn't allowed or implemented,
 *   or an overlay still carries a `config:` block
 */
export function assemble(docs, { settings = {}, overlays = [], domains = [], capabilities = [], ...rest } = {}) {
  // What's built is chosen by domain or capability.
  if ('apis' in rest) throw new Error('build no longer takes apis. Choose with domains or capabilities.');
  checkSettings(settings);
  // Loading ends with the set's changes to its packages' blueprint.yaml, the
  // overlays that extend one, so every generator and validator reads each
  // package as the set has it.
  const packageConfigOverlays = overlays.filter((o) => changesPackage(o, docs));
  const contractOverlays = overlays.filter((o) => !changesPackage(o, docs));
  refuseOverlayConfig(packageConfigOverlays);
  const configured = applyOverlays(docs, packageConfigOverlays, { packages: true });
  docs = configured.docs;
  const { outputs } = settings;
  refuseFilesInGeneratorsFolder(docs, outputs);
  // What build:load generators add, before anything else, so overlays and
  // every pass after them apply to it.
  const loaded = addFromGenerators(docs, 'build:load', settings);
  const generatedOverlays = loaded.docs.filter((doc) => doc.type === 'overlay' && !docs.includes(doc)).map((doc) => doc.content);
  docs = loaded.docs;
  // A package's own overlays are part of it, as a Kustomize base's patches
  // are: its contracts can need them, such as roles one adds to the
  // framework's. So they apply wherever it's used, before the set's, in the
  // order discover lists the packages, each after the packages it uses; then
  // those packages' build:load generators returned.
  const packageOverlays = docs
    .filter((doc) => doc.type === 'overlay' && doc.relativePath && folderIn(doc.relativePath) !== '.')
    .map((doc) => doc.content);
  const allOverlays = [...packageOverlays, ...generatedOverlays, ...contractOverlays];
  refuseOverlayConfig(allOverlays);

  // Order is load-bearing, not incidental:
  //   overlays first, the packages' and then the set's, so every later pass
  //     sees them
  //   generation next, from the contracts as the state has them, so what a
  //     ruleset, state machine or composition implies follows its overlay,
  //     and every later pass covers the generated documents too
  //   choosing after the overlays, so they see the whole set
  //   graphs after choosing, from the rules as the state has them, and only
  //     for the rules kept
  //   the build:overlay and build:core generators at the points they're named
  //     for, so what they add joins the set there
  const pipeline = [
    (set) => applyOverlays(set, allOverlays),
    (set) => addFromGenerators(set, 'build:overlay', settings),
    (set) => addGenerated(set, outputs),
    (set) => addServers(set),
    (set) => injectEnumSources(set),
    (set) => closeEmptyPolymorphicTypes(set),
    (set) => expandEmitTypes(set),
    (set) => resolveRelationshipAnnotations(set, settings.relationships?.style ?? null),
    (set) => choose(set, { domains, capabilities }),
    (set) => addGraphs(set, outputs),
    (set) => addFromGenerators(set, 'build:core', settings),
  ];

  const warnings = [...configured.warnings, ...loaded.warnings];
  const applied = [...configured.applied, ...loaded.applied];
  // What generators returned that isn't a contract, written as it is.
  const files = [...loaded.files];

  const resolved = pipeline.reduce((set, pass) => {
    const result = pass(set);
    warnings.push(...result.warnings);
    applied.push(...result.applied);
    files.push(...(result.files ?? []));
    return result.docs;
  }, docs);

  // Which folder holds each package's files, and their URL prefix, and the
  // source events are sent from, for the caller to write beside the build (manifest.js).
  // And a digest of the contracts, as an image's digest names it, so a
  // release says which build it came from, and a tool given several releases
  // can tell they're of one build.
  const manifest = { build: digestOf(resolved), ...buildManifest(resolved, settings) };
  return { docs: resolved, warnings, applied, manifest, files };
}

/**
 * A SHA-256 of a build's contracts, each at its place in the set: the same
 * contracts give the same digest wherever and whenever they're built, and a
 * change to any gives another.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {string} Such as `sha256:3f9a…`
 */
function digestOf(docs) {
  const contracts = docs.filter((doc) => doc.relativePath).map((doc) => [doc.relativePath, doc.content]).sort(([a], [b]) => a.localeCompare(b));
  return `sha256:${createHash('sha256').update(JSON.stringify(contracts)).digest('hex')}`;
}

/**
 * The build's former name.
 *
 * @deprecated Use `build`. `resolve` will be removed in a future minor version.
 * @param {import('../types.js').Doc[]} docs
 * @param {object} [options]
 * @returns {import('../types.js').BuildResult}
 */
export function resolve(docs, options) {
  return build(docs, options);
}

/**
 * Add what the contracts generate: the API document beside each rules file,
 * the events AsyncAPI beside each OpenAPI document, and the endpoints
 * compositions, rulesets and state machine actions imply, applied as
 * overlays. Run on the overlaid set, so a state that moves a ruleset's
 * endpoint or describes an event differently sees that in what is generated.
 *
 * A state doesn't overlay a generated document; it changes what generation
 * reads.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[] }}
 */
function addGenerated(docs, outputs) {
  const added = [...rulesApis(docs), ...eventsAsyncapis(docs)].map(besideItsSource(docs, outputs));
  const set = [...docs, ...added];
  const result = applyOverlays(set, generatedOverlays(set));
  const applied = added.length ? [`Generated ${added.map((doc) => doc.relativePath).join(', ')}`] : [];
  return { ...result, applied: [...applied, ...result.applied] };
}

/**
 * Add the graph each ruleset compiles to, beside its rules file, so validation
 * checks it against graph-schema.yaml and the build holds what the rules
 * engine runs. The same compiler as `generate(docs, 'graph')`.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[] }}
 */
function addGraphs(docs, outputs) {
  const added = generate(docs, 'graph')
    .map(({ path, graph }) => besideItsSource(docs, outputs)({ path, relativePath: path, type: 'graph', content: graph }));
  const applied = added.length ? [`Compiled ${added.map((doc) => doc.relativePath).join(', ')}`] : [];
  return { docs: [...docs, ...added], warnings: [], applied };
}

/**
 * Make a document core generates into a Doc of the set. It sits beside the
 * one it comes from, so it takes its URL from the same folder's prefix, as
 * other contracts would name it, and comes from the package of the folder
 * it's in, its generators' folder included.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @returns {(doc: object) => import('../types.js').Doc}
 */
function besideItsSource(docs, outputs) {
  const manifest = manifestOf(docs, outputs);
  const packages = new Map(docs.filter((doc) => doc.type === 'package').flatMap((doc) => [
    [folderIn(doc.relativePath), doc.package],
    ...(doc.package ? [[generatedFolder(outputs, doc.package), doc.package]] : []),
  ]));
  return (doc) => toDoc({ ...doc, url: urlFrom(manifest, doc), package: packages.get(folderIn(doc.relativePath)) ?? null });
}

/**
 * Refuse a set whose own files are in the folder generators' files go in,
 * where they'd be taken for a package's.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {{ generators?: string }} [outputs] - The set's `outputs` setting
 * @throws {Error} Naming the files, and the setting to choose another folder with
 */
function refuseFilesInGeneratorsFolder(docs, outputs) {
  for (const [folder, setting, example] of [[generatorsFolder(outputs), 'generators', 'generated-files'], [distFolder(outputs), 'dist', 'dist-files']]) {
    const inside = docs.filter((doc) => doc.relativePath?.startsWith(`${folder}/`)).map((doc) => doc.relativePath);
    if (inside.length === 0) continue;
    throw new Error(
      `${folder}/ is where generators' files go in the build, but the set has files there: ${inside.join(', ')}. ` +
        `Choose another folder with outputs.${setting} in blueprint.yaml, such as outputs: { ${setting}: ${example} }.`,
    );
  }
}

/**
 * Keep only the chosen domains and capabilities, and what they need to stand
 * on their own (select.js); the whole set when nothing is chosen.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {{ domains: string[], capabilities: string[] }} choice
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[] }}
 */
function choose(docs, { domains, capabilities }) {
  if (!domains.length && !capabilities.length) return { docs, warnings: [], applied: [] };
  const kept = selectDocs(docs, { domains, capabilities, schemaRefs: blueprintSchemaRefs });
  const named = [...domains.map((d) => `domain ${d}`), ...capabilities.map((c) => `capability ${c}`)].join(', ');
  return { docs: kept, warnings: [], applied: [`Kept ${kept.length} of ${docs.length} documents: ${named}, with what they need`] };
}

const schemaRefCache = new Map();

/** The `$ref`s a blueprint schema makes, by its file name; none for one core doesn't ship. */
function blueprintSchemaRefs(name) {
  if (!schemaRefCache.has(name)) {
    let refs = [];
    try {
      const text = readFileSync(join(schemasDir, name), 'utf8');
      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (typeof node.$ref === 'string') refs.push(node.$ref);
        for (const value of Object.values(node)) walk(value);
      };
      walk(yaml.load(text));
    } catch {
      refs = [];
    }
    schemaRefCache.set(name, refs);
  }
  return schemaRefCache.get(name);
}
