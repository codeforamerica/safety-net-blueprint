/**
 * Build a contract set.
 *
 * Applies overlays, adds what the contracts generate, injects cross-file enum
 * values and gives emitted events their full types, then validates the result
 * and, when it passes, runs installed packages' build:validate-phase generators.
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
import { injectEnumSources } from './build/enum-sources.js';
import { expandEmitTypes } from './build/emits.js';
import { addServers } from './build/servers.js';
import { resolveRelationshipAnnotations } from './build/relationships.js';
import { manifestOf, urlFrom, folderIn } from './manifest.js';
import { toDoc } from './doc.js';
import { refuseOverlayConfig } from './build/settings.js';
import { checkSettings } from './read-package.js';
import { generatedOverlays, rulesApis, eventsAsyncapis } from './generate.js';
import { readFileSync } from 'fs';
import { join } from 'path';
import yaml from 'js-yaml';
import { selectDocs } from './select.js';
import { schemasDir } from './paths.js';
import { refuseUnrunPhases, runGenerators } from './generators.js';
import { validate } from './validate.js';

/**
 * Build a contract set: put it together (assemble), validate what that gives,
 * and, when it passes, run installed packages' build:validate-phase
 * generators, so a caller writes the result and nothing more. The CLI's build
 * is that caller; it knows nothing about phases or generators.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {object} [options] - As `assemble` takes them
 * @returns {import('../types.js').BuildResult}
 * @throws {Error} As `assemble` does, and when a generator fails (generators.js)
 */
export function build(docs, options = {}) {
  const assembled = assemble(docs, options);
  // The assembled set, checked; then what generators of the build:validate
  // phase add, only when the check passes, since they read what it checked
  // and would otherwise make files from contracts known to be wrong.
  const validation = validate(assembled.docs);
  const passed = validation.results.every((result) => result.errors.length === 0);
  const files = passed ? runGenerators(assembled.docs, 'build:validate') : [];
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
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[], manifest: object }}
 * @throws {Error} When a domain or capability is none the set declares
 * @throws {Error} When an `x-enum-source` names no values, listing every one that doesn't
 * @throws {Error} When a setting isn't one, or its value isn't allowed or implemented,
 *   or an overlay still carries a `config:` block
 * @throws {Error} When a package lists a generator in a phase nothing runs yet
 */
export function assemble(docs, { settings = {}, overlays = [], domains = [], capabilities = [], ...rest } = {}) {
  // What's built is chosen by domain or capability.
  if ('apis' in rest) throw new Error('build no longer takes apis. Choose with domains or capabilities.');
  checkSettings(settings);
  // A generator in a phase nothing runs yet would be left out of the build
  // silently; refuse it instead (generators.js).
  refuseUnrunPhases(docs);
  // A package's own overlays are part of it, as a Kustomize base's patches
  // are: its contracts can need them, such as roles one adds to the
  // framework's. So they apply wherever it's used, before the set's, in the
  // order discover lists the packages, each after the packages it uses.
  const packageOverlays = docs
    .filter((doc) => doc.type === 'overlay' && doc.relativePath && folderIn(doc.relativePath) !== '.')
    .map((doc) => doc.content);
  const allOverlays = [...packageOverlays, ...overlays];
  refuseOverlayConfig(allOverlays);

  // Order is load-bearing, not incidental:
  //   overlays first, the packages' and then the set's, so every later pass
  //     sees them
  //   generation next, from the contracts as the state has them, so what a
  //     ruleset, state machine or composition implies follows its overlay,
  //     and every later pass covers the generated documents too
  //   choosing after the overlays, so they see the whole set
  const pipeline = [
    (set) => applyOverlays(set, allOverlays),
    (set) => addGenerated(set),
    (set) => addServers(set),
    (set) => injectEnumSources(set),
    (set) => expandEmitTypes(set),
    (set) => resolveRelationshipAnnotations(set, settings.relationships?.style ?? null),
    (set) => choose(set, { domains, capabilities }),
  ];

  const warnings = [];
  const applied = [];

  const resolved = pipeline.reduce((set, pass) => {
    const result = pass(set);
    warnings.push(...result.warnings);
    applied.push(...result.applied);
    return result.docs;
  }, docs);

  // Which folder holds each package's files, and their URL prefix, and the
  // source events are sent from, for the caller to write beside the build (manifest.js).
  const source = settings.events?.source ?? null;
  const manifest = { ...(source ? { events: { source } } : {}), ...manifestOf(resolved) };
  return { docs: resolved, warnings, applied, manifest };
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
 * @returns {{ docs: import('../types.js').Doc[], warnings: string[], applied: string[] }}
 */
function addGenerated(docs) {
  // A generated document sits beside the one it comes from, so it takes its
  // URL from the same folder's prefix, as other contracts would name it.
  const manifest = manifestOf(docs);
  // And it comes from the package of the folder it's in.
  const packages = new Map(docs.filter((doc) => doc.type === 'package').map((doc) => [folderIn(doc.relativePath), doc.package]));
  const added = [...rulesApis(docs), ...eventsAsyncapis(docs)]
    .map((doc) => toDoc({ ...doc, url: urlFrom(manifest, doc), package: packages.get(folderIn(doc.relativePath)) ?? null }));
  const set = [...docs, ...added];
  const result = applyOverlays(set, generatedOverlays(set));
  const applied = added.length ? [`Generated ${added.map((doc) => doc.relativePath).join(', ')}`] : [];
  return { ...result, applied: [...applied, ...result.applied] };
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
