#!/usr/bin/env node
/**
 * blueprint-build: build a contract set, once, the same for every environment.
 * blueprint-release releases the build for each environment.
 *
 * This script applies OpenAPI Overlay Specification (1.0.0) transformations
 * to base schemas, producing the build.
 *
 * Two-pass processing:
 *   1. Scan all files to determine where each target path exists
 *   2. Apply actions with smart file scoping:
 *      - Target in 0 files → warning
 *      - Target in 1 file → auto-apply to that file
 *      - Target in 2+ files → require file/files property
 *
 * Usage:
 *   blueprint-build --spec=./openapi --out=./build
 *   blueprint-build --spec=./openapi --overlay=./overlays/california --out=./build
 *   blueprint-build --spec=./my-spec.yaml --overlay=./my-overlay.yaml --out=./build
 *
 * Flags:
 *   --spec       A spec file, a contract set's directory, or the blueprint.yaml of
 *                a set that uses contract packages (required)
 *   --overlay    Path to overlay file or directory (optional; omit to copy base specs unchanged)
 *   --out        Output directory for built specs (required)
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync, realpathSync, statSync } from 'fs';
import { join, dirname, relative, resolve, basename } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { bundleSpec } from './lib/bundle.js';
import { parseFlags } from './lib/flags.js';
import {
  discover,
  load,
  generate,
  build as coreBuild,
} from '@codeforamerica/blueprint-core';


const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// =============================================================================
// Argument Parsing
// =============================================================================

const FLAGS = {
  spec: { type: 'string', multiple: true, default: [] },
  overlay: { type: 'string', multiple: true, default: [] },
  out: { type: 'string' },
  // Refused: what's built is chosen by domain or capability.
  api: { type: 'string', multiple: true, default: [] },
  domain: { type: 'string', multiple: true, default: [] },
  capability: { type: 'string', multiple: true, default: [] },
  bundle: { type: 'boolean', default: false },
  verbose: { type: 'boolean', default: false },
  // Before, a set with no overlays and nothing to generate was copied
  // unchanged unless --resolve was given. Now it's always built.
  resolve: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

function parseOptions() {
  const flags = parseFlags(FLAGS);
  if (flags.resolve) {
    console.warn('--resolve is no longer needed, and is ignored: blueprint-build always builds. It will be removed in a future minor version.');
  }
  if (flags.api.length > 0) {
    console.error('Error: --api is no longer taken. Choose with --domain or --capability.');
    process.exit(1);
  }
  // One contract set. A second --spec used to replace the first without a word.
  if (flags.spec.length > 1) {
    console.error('Error: --spec is given more than once; blueprint-build takes one contract set');
    process.exit(1);
  }
  // --overlay is repeatable, applied in the order given, after the overlays
  // of the contract packages the set uses, which the build applies itself.
  return {
    spec: flags.spec[0] ?? null,
    overlays: flags.overlay,
    out: flags.out ?? null,
    domains: flags.domain,
    capabilities: flags.capability,
    bundle: flags.bundle,
    verbose: flags.verbose,
    help: flags.help ?? false,
  };
}

function showHelp() {
  console.log(`
Build a contract set

Applies overlays, generates what the contracts imply, and writes the build,
the same for every environment.

Usage:
  blueprint-build --spec=<path> --out=<dir> [<flags>]

Flags:
  --spec=<path>      The contracts: a spec file, a directory, or the
                     blueprint.yaml of a set that uses contract packages,
                     which brings those packages along (required)
  --overlay=<path>   Path to overlay file or directory (optional; repeatable,
                     applied in the order given)
  --out=<dir>        Where to write the build (required)
  --bundle           Replace every $ref, internal or external, with what it
                     points to, so each spec stands alone (a circular one stays)
  --domain=<name>    Keep only this domain, with what it needs to stand on its
                     own: its own API and any it declares within it.
                     Repeatable, and adds to --capability.
  --capability=<name>  Keep only this capability (x-capability), likewise
  --verbose          Print a per-schema relationship-resolution summary
  -h, --help         Show this help message

Overlays apply in the order given. The overlays of the contract packages the
set uses are part of those packages, and apply first, without being given:
each package's after those of the packages it uses.

With --bundle, every $ref is dereferenced inline, within a file as well as across files.
This is the build, the same for every environment, as the Twelve-Factor App's
build, release, run puts it (https://12factor.net/build-release-run). A \${VAR}
is left as written, and carried into what's generated from its document.
Release the build for each environment with blueprint-release, without building
again: it applies the environment's overlay and fills in the \${VAR}s.
With --domain or --capability, only what's chosen is written: the documents
declaring it, everything they $ref or extend, the parts of platform they use
(events, timers, registries), and the scenarios whose every document is kept.
A type whose resource is left out, such as a transcript's interview, is mapped
to External, so the folder validates on its own and everything built from it
covers only what was chosen.

Examples:
  blueprint-build --spec=./src --overlay=./overlays --out=./build
  blueprint-build --spec=eligibility-openapi.yaml --overlay=my-overlay.yaml --out=./build
  blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
  blueprint-build --spec=./src --overlay=./overlays --bundle --out=./bundled
  blueprint-build --spec=./src --overlay=./overlays --capability=transcripts --out=./build
`);
}

// =============================================================================
// Event Type Prefix Injection
// =============================================================================

// =============================================================================
// File Collection
// =============================================================================

/**
 * Recursively collect all YAML files with their relative paths and contents
 */
function collectYamlFiles(sourceDir, baseDir = sourceDir) {
  const files = readdirSync(sourceDir, { withFileTypes: true });
  let yamlFiles = [];

  for (const file of files) {
    const sourcePath = join(sourceDir, file.name);

    if (file.isDirectory()) {
      if (file.name === 'node_modules') continue;
      yamlFiles = yamlFiles.concat(collectYamlFiles(sourcePath, baseDir));
    } else if (file.name.endsWith('.yaml')) {
      const relativePath = relative(baseDir, sourcePath);
      const content = readFileSync(sourcePath, 'utf8');
      const spec = yaml.load(content, { schema: yaml.CORE_SCHEMA });
      if (spec?.info?.['x-status'] === 'deprecated') continue;
      yamlFiles.push({ relativePath, sourcePath, spec });
    }
  }

  return yamlFiles;
}

/**
 * Recursively discover all overlay YAML files in the overlays directory.
 * Each file must have `overlay: 1.0.0` at the top level to be recognized.
 */
function discoverOverlayFiles(overlaysDir) {
  if (!existsSync(overlaysDir)) {
    return [];
  }

  const overlayFiles = [];

  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.name.endsWith('.yaml')) {
        // An overlay that does not parse is an error, not a file to skip:
        // skipping it dropped its changes without a word.
        const parsed = load(fullPath).content;
        if (parsed && parsed.overlay === '1.0.0') {
          overlayFiles.push(fullPath);
        }
      }
    }
  }

  walk(overlaysDir);
  return overlayFiles.sort();
}

// =============================================================================
// Overlay Resolution
// =============================================================================

// =============================================================================
// File Type Predicates
// =============================================================================
//
// Asset type is identified from the spec content itself — $schema field for
// blueprint YAML files, openapi/asyncapi fields for API specs — rather than
// from filename patterns. This is more robust: the content explicitly declares
// its type, independent of the naming convention used by a given deployment.
//
// Filename-based checks remain only where no parsed spec is available (e.g.,
// the pre-parse quick check at startup to decide whether generators will run).

// =============================================================================
// Environment Filtering
// =============================================================================

// =============================================================================
// Canonical URI rewriting
// =============================================================================

/** blueprint-core's npm name: each of the framework's files has it as its `package`. */
const FRAMEWORK = '@codeforamerica/blueprint-core';

/**
 * Rewrite each `$ref` to a contract file's URL, and each scenario source's
 * `url` naming one, into a relative path to where that file is written, so
 * the build can be read file by file.
 *
 * A file's URL is the one its package gives it (`Doc.url`): with the
 * framework's `https://blueprint.codeforamerica.org/core/`,
 * `.../core/defs/enums.yaml#/$defs/RoleType` from `domains/intake/x.yaml`
 * becomes `../../packages/@codeforamerica/blueprint-core/defs/enums.yaml#/$defs/RoleType`. A URL naming no
 * file in the build is left as it is.
 *
 * @param {object} spec - The spec object to rewrite
 * @param {string} specRelativePath - The relative output path of this spec file
 * @param {Map<string, string>} files - Each file's URL → its relative output path
 */
function rewriteUrlRefs(spec, specRelativePath, files) {
  function walk(node) {
    if (node === null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(walk);
    const result = {};
    for (const [key, value] of Object.entries(node)) {
      // A $ref, or a scenario's source (sourceDescriptions[].url), naming a file.
      const [url, fragment] = (key === '$ref' || key === 'url') && typeof value === 'string' ? value.split('#') : [];
      const target = url && files.get(url);
      if (target) {
        const rel = relative(dirname(specRelativePath) || '.', target).replace(/\\/g, '/');
        result[key] = fragment !== undefined ? `${rel}#${fragment}` : rel;
      } else {
        result[key] = typeof value === 'object' ? walk(value) : value;
      }
    }
    return result;
  }
  return walk(spec);
}


// =============================================================================
// x-enum-source Injection
// =============================================================================

// =============================================================================
// Output
// =============================================================================

/**
 * Write built specs to target directory
 */
function writeBuiltSpecs(results, targetDir) {
  for (const [relativePath, spec] of results) {
    const targetPath = join(targetDir, relativePath);
    const targetDirPath = dirname(targetPath);

    mkdirSync(targetDirPath, { recursive: true });

    const output = yaml.dump(spec, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
      forceQuotes: false
    });
    writeFileSync(targetPath, output);
  }
}

// =============================================================================
// Main
// =============================================================================

async function main() {
  const options = parseOptions();
  if (options.help) {
    showHelp();
    process.exit(0);
  }

  if (!options.spec) { console.error('Error: --spec is required'); process.exit(1); }
  if (!options.out) { console.error('Error: --out is required'); process.exit(1); }

  const specPath = resolve(options.spec);
  const outDir = resolve(options.out);

  if (!existsSync(specPath)) {
    console.error(`Error: Spec path does not exist: ${specPath}`);
    process.exit(1);
  }

  // A blueprint.yaml is a set that uses packages, not a single spec.
  const specIsFile = statSync(specPath).isFile() && basename(specPath) !== 'blueprint.yaml';

  // Clean and recreate output directory (skip when resolving in place)
  if (resolve(specPath) !== resolve(outDir)) {
    if (existsSync(outDir)) {
      rmSync(outDir, { recursive: true });
    }
  }
  mkdirSync(outDir, { recursive: true });

  console.log(`Spec:   ${specPath}`);
  console.log(`Output: ${outDir}`);

  // Load the contract set. Deprecated specs are kept for consumers still on
  // them but are not built — discover reports every file and leaving them
  // out is the caller's decision, not core's.

  // discover brings along what the contracts point at: the framework, and,
  // when --spec is the set's blueprint.yaml, the contract packages it uses.
  // For a single file, that's the framework and the file.
  let docs;
  if (specIsFile) {
    docs = discover(dirname(specPath))
      .filter((file) => file.path === specPath || file.package === FRAMEWORK)
      .map(load);
  } else {
    docs = discover(specPath).map(load);
  }

  // The set's settings, from its blueprint.yaml, which discover has checked.
  // A folder is read as a set with none, so one whose blueprint.yaml makes
  // some is refused rather than built without them.
  const blueprintPath = specIsFile ? null : basename(specPath) === 'blueprint.yaml' ? specPath : join(specPath, 'blueprint.yaml');
  // Its other fields are the package's, not settings: where its contracts are,
  // its URL prefix, its validators and its generators.
  const { $schema: _schema, sources: _sources, url: _url, validators: _validators, generators: _generators, ...setSettings } = blueprintPath && existsSync(blueprintPath)
    ? yaml.load(readFileSync(blueprintPath, 'utf8')) ?? {}
    : {};
  if (blueprintPath !== specPath && Object.keys(setSettings).length > 0) {
    console.error(`Error: ${blueprintPath} makes settings (${Object.keys(setSettings).join(', ')}), which apply only when the set is built from it. Build with --spec=${blueprintPath}.`);
    process.exit(1);
  }
  const settings = blueprintPath === specPath ? setSettings : {};

  let allWarnings = [];

  // Everything from here to the write is the core pipeline. The CLI's job is
  // to find the inputs, decide the output location, and report — not to
  // reimplement contract transformation.
  const authoredOverlays = [];

  for (const overlayPath of options.overlays) {
    const overlayInput = resolve(overlayPath);

    if (!existsSync(overlayInput)) {
      console.error(`Error: Overlay path does not exist: ${overlayInput}`);
      process.exit(1);
    }

    const overlayIsFile = statSync(overlayInput).isFile();
    const overlayFiles = overlayIsFile ? [overlayInput] : discoverOverlayFiles(overlayInput);

    let count = 0;
    for (const file of overlayFiles) {
      const doc = load({ path: file, relativePath: relative(overlayIsFile ? dirname(overlayInput) : overlayInput, file) });
      // A file carrying only a `config:` block is passed on too, so the build
      // can say where its settings go now.
      if (Array.isArray(doc.content?.actions) || doc.content?.config) {
        authoredOverlays.push(doc.content);
        count++;
      }
    }

    console.log(`Overlay: ${overlayInput} (${count} document(s))`);
  }

  // The framework's files. Shared schemas, components and the platform domain
  // — infrastructure every set needs — declare no capability and always stay.
  // Every other framework file declares the capability it belongs to, and
  // stays only when the set lists that capability in its blueprint.yaml's
  // `capabilities` — so a set takes the framework's transcripts without
  // anything else the framework adds to communication.
  const isFramework = (doc) => doc.package === FRAMEWORK;
  const frameworkDocs = docs.filter(isFramework);
  if (frameworkDocs.length === 0) {
    console.error("Error: none of blueprint-core's framework contracts were found.");
    console.error('This usually means blueprint-core was installed from an incomplete tarball. Re-install @codeforamerica/blueprint-core.');
    process.exit(1);
  }
  const available = [...new Set(frameworkDocs.map((doc) => doc.capability).filter(Boolean))].sort();
  const wanted = settings.capabilities ?? [];
  const unknown = wanted.filter((name) => !available.includes(name));
  if (unknown.length > 0) {
    console.error(`Error: capabilities in ${blueprintPath} names ${unknown.map((n) => `"${n}"`).join(', ')}, which the framework does not provide. Available: ${available.join(', ') || 'none'}.`);
    process.exit(1);
  }

  docs = docs.filter((doc) => !isFramework(doc) || !doc.capability || wanted.includes(doc.capability));
  console.log(`Framework: ${docs.filter(isFramework).length} file(s)${wanted.length ? `; capabilities: ${wanted.join(', ')}` : ''}`);

  // Generated documents — the rules API, the events AsyncAPI and the endpoints
  // rulesets, state machines and compositions imply — come from the build, which
  // builds them after the state's overlays so they describe the contracts as
  // overlaid (#500).
  const built = coreBuild(docs, {
    settings,
    overlays: authoredOverlays,
    domains: options.domains,
    capabilities: options.capabilities,
  });
  // What was kept, when only part of the set was asked for.
  built.applied.filter((line) => line.startsWith('Kept ')).forEach((line) => console.log(line));

  allWarnings = allWarnings.concat(built.warnings);
  if (options.verbose) built.applied.forEach((line) => console.log(`  ${line}`));

  // Whether to write and whether to succeed are separate decisions.
  //
  // Schema conformance is a precondition: it can only be checked here, after
  // overlays and while canonical URIs still resolve, and every transform below
  // is meaningless on documents that fail it. So it blocks the write.
  //
  // Every other check describes the output rather than the input, and works
  // just as well on the written files — that is what `npm run validate` does.
  // Blocking on those would make the build unusable on a contract set that is
  // mid-edit, and would hide the very artifacts you need to see to understand
  // why they are wrong. They are written, reported, and the command still
  // exits non-zero so CI cannot mistake them for good.
  const { validation } = built;
  console.log('');
  console.log(validation.report);

  const errors = validation.results.flatMap((result) => result.errors);
  const conformance = errors.filter((error) => error.rule === 'schema-conformance');

  if (conformance.length > 0) {
    console.error('\nSchema validation failed. Fix the errors above before building.');
    process.exit(1);
  }

  let currentResults = new Map(built.docs.map((doc) => [doc.relativePath, doc.content]));

  // Compiled from the built rules documents, so a state's overlay reaches
  // the graph the engine runs, not only the document beside it. Compiled
  // before overlays, a graph kept the base ruleset while the rules document
  // showed the state's (#467). A graph isn't a contract document, so it joins
  // the write map below rather than the build.
  const graphs = generate(built.docs, 'graph');

  // Compiled rules graphs are written alongside the contracts they came from.
  // They join the write map rather than the document set: they are generated
  // output, not contracts being built and validated.
  for (const { path: graphPath, graph } of graphs) {
    currentResults.set(graphPath, graph);
  }

  // Remove overlay files from output (they've been applied)
  for (const [relativePath] of currentResults) {
    if (relativePath.startsWith('overlays/') || relativePath.startsWith('overlays\\')) {
      currentResults.delete(relativePath);
    }
  }

  // Rewrite $refs to contract files' URLs into relative paths before writing,
  // so nothing that reads the build needs to know where a URL's file is.
  const files = new Map(built.docs.filter((doc) => doc.url).map((doc) => [doc.url, doc.relativePath]));
  for (const [relativePath, spec] of currentResults) {
    currentResults.set(relativePath, rewriteUrlRefs(spec, relativePath, files));
  }

  // Write built specs, and the manifest that marks the folder as built and
  // gives its files back their URLs.
  writeBuiltSpecs(currentResults, outDir);
  mkdirSync(join(outDir, '.blueprint'), { recursive: true });
  writeFileSync(
    join(outDir, '.blueprint/manifest.yaml'),
    `# Written by blueprint-build. Don't edit.\n${yaml.dump(built.manifest, { lineWidth: -1 })}`,
  );

  // The files installed packages' generators added, each package's under
  // generated/PACKAGE-NAME/; their contracts are among the built documents
  // above. Core runs the build:validate phase's only on a set that passed. A
  // binary file comes as base64.
  for (const { path: filePath, content, encoding } of built.files) {
    mkdirSync(dirname(join(outDir, filePath)), { recursive: true });
    writeFileSync(join(outDir, filePath), encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  }
  if (built.files.length > 0) console.log(`\nGenerators wrote ${built.files.length} file(s) in ${outDir}`);
  const validatePhase = built.docs.some((doc) => doc.type === 'package' && doc.content?.generators?.some((g) => g.phase === 'build:validate'));
  if (errors.length > 0 && validatePhase) console.log("\nThe build:validate phase's generators didn't run, since validation failed.");

  // Bundle: dereference all external $refs to produce self-contained specs
  // Done after overlays so that $ref targets reflect overlay changes
  if (options.bundle) {
    console.log('\nBundling: inlining external $refs...');
    for (const [relativePath, spec] of currentResults) {
      const filePath = join(outDir, relativePath);
      const dereferenced = await bundleSpec(filePath);
      const output = yaml.dump(dereferenced, {
        lineWidth: -1,
        noRefs: true,
        quotingType: '"',
        forceQuotes: false
      });
      writeFileSync(filePath, output);
      console.log(`  ✓ ${relativePath}`);
    }
    // Every file stays, as in an unbundled build. One that was only a $ref
    // target is no longer needed, but the framework's and packages' folders
    // also hold APIs of their own, such as the platform's events API.
  }

  // Display warnings if any
  if (allWarnings.length > 0) {
    console.log('');
    console.log('Warnings:');
    for (const warning of allWarnings) {
      console.log(`  ! ${warning}`);
    }
  }

  console.log('');
  console.log(`Built specs written to ${outDir}`);

  // The artifacts are on disk either way; the exit code is what tells CI
  // whether they are trustworthy.
  if (errors.length > 0) {
    console.error(`\n${errors.length} validation error(s) — see the report above.`);
    process.exit(1);
  }
}

// Exported for testing. Only what remains the CLI's own concern: finding
// files and rewriting canonical URIs to relative paths
// at write time. Everything else moved to blueprint-core and is tested there.
export {
  discoverOverlayFiles,
  rewriteUrlRefs,
  main,
};

// Run main when executed directly
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(resolve(process.argv[1]));
if (isDirectRun) {
  main().catch((error) => {
    console.error('Error:', error.message);
    process.exit(1);
  });
}
