/**
 * rules-docs/build.js
 *
 * Discovers *-graph.yaml files from the built contracts directory,
 * matches annotation and policy files by domain, and generates per-ruleset
 * HTML pages plus an index into <contentDir>/rules-docs/.
 *
 * Also copies the blueprint-rules-engine browser bundle (dist/browser.js)
 * into the output directory as rules-engine.js, so ruleset pages can load
 * it with a relative <script> tag — no server required.
 */

import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { load } from 'js-yaml';
import { discover, extract, load as loadDoc } from '@codeforamerica/blueprint-core';
import { contractFileMap } from '../contract-files.js';
import { citedRegistries } from '../annotations.js';
import { generateRulesetHtml, generateIndexHtml } from './generate-html.js';
import { specDirOption } from '../lib/paths.js';
import { scriptFlags } from '../lib/flags.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, specDir: string }} opts
 */
export function build({ contentDir, specDir, resolvedDir }) {
  specDir = specDirOption(specDir, resolvedDir);
const outputDir  = join(contentDir, 'rules-docs');
const hubHref    = relative(outputDir, join(contentDir, 'index.html'));

mkdirSync(outputDir, { recursive: true });
readdirSync(outputDir).filter(f => f.endsWith('.html') || f === 'rules-engine.js')
  .forEach(f => rmSync(join(outputDir, f)));

// ── Discover graph files ──────────────────────────────────────────────────────

const graphFiles = readdirSync(specDir, { recursive: true })
  .filter(f => typeof f === 'string' && f.endsWith('-graph.yaml'))
  .map(f => join(specDir, f));

// Return, never exit. This runs as one call inside build.js, so ending the
// process here ended the whole explorer build — and with status 0, so every
// caller recorded a success. Everything ordered after this tool (the event
// catalog, the API reference and the hub itself) went
// unwritten for five weeks while preflight stayed green.
if (!graphFiles.length) {
  console.log(`No *-graph.yaml files found in ${specDir} — skipping rules-docs`);
  return { skipped: 'no rule graphs in the contract set' };
}

// ── Load registries, keyed by domain, then type, then entry id ───────────────
// Any registry type is picked up; nothing here names one. A registry is a
// domain's list, so two domains can each have one of a type.

const registries = {};
const registryFiles = readdirSync(specDir, { recursive: true })
  .filter(f => typeof f === 'string' && (f.endsWith('.yaml') || f.endsWith('.yml')))
  .map(f => join(specDir, f));
for (const rf of registryFiles) {
  let doc;
  try { doc = load(readFileSync(rf, 'utf8')); } catch { continue; }
  if (!doc?.type || !doc.domain || typeof doc.entries !== 'object') continue;
  const byType = (registries[doc.domain] ??= {});
  byType[doc.type] = { ...(byType[doc.type] ?? {}), ...doc.entries };
}

// ── Load ruleset input schemas (for placeholder detection) ────────────────────
// Finds *-rules.yaml files and indexes ruleset.inputs by domain → ruleset.

const RULES_SCHEMA = 'rules-schema.yaml';
const rulesetInputsByDomainRuleset = {};
const rulesFiles = readdirSync(specDir, { recursive: true })
  .filter(f => typeof f === 'string' && f.endsWith('-rules.yaml'))
  .map(f => join(specDir, f));
for (const rf of rulesFiles) {
  const doc = load(readFileSync(rf, 'utf8'));
  if (!doc?.$schema?.endsWith(RULES_SCHEMA)) continue;
  const domain = doc.domain;
  if (!domain) continue;
  for (const [ruleset, val] of Object.entries(doc.rulesets ?? {})) {
    if (!rulesetInputsByDomainRuleset[domain]) rulesetInputsByDomainRuleset[domain] = {};
    rulesetInputsByDomainRuleset[domain][ruleset] = val.inputs ?? {};
  }
}

// ── Load examples by domain → ruleset ────────────────────────────────────────

const EXAMPLES_SCHEMA = 'rules-examples-schema.yaml';
const examplesByDomainRuleset = {};
const examplesFiles = readdirSync(specDir, { recursive: true })
  .filter(f => typeof f === 'string' && f.endsWith('-rules-examples.yaml'))
  .map(f => join(specDir, f));
for (const ef of examplesFiles) {
  const doc = load(readFileSync(ef, 'utf8'));
  if (!doc?.$schema?.endsWith(EXAMPLES_SCHEMA)) continue;
  const domain = doc.domain;
  if (!domain) continue;
  for (const [ruleset, val] of Object.entries(doc.rulesets ?? {})) {
    if (!examplesByDomainRuleset[domain]) examplesByDomainRuleset[domain] = {};
    examplesByDomainRuleset[domain][ruleset] = val.examples ?? [];
  }
}

// ── Load annotations by domain, indexed by fact path ──────────────────────────

const annotationsByDomain = {};
const annotationFiles = readdirSync(specDir, { recursive: true })
  .filter(f => typeof f === 'string' && f.endsWith('-annotations.yaml'))
  .map(f => join(specDir, f));
for (const af of annotationFiles) {
  const doc = load(readFileSync(af, 'utf8'));
  const domain = doc?.domain;
  if (!domain) continue;
  if (!annotationsByDomain[domain]) annotationsByDomain[domain] = {};
  for (const [key, value] of Object.entries(doc.facts ?? {})) {
    annotationsByDomain[domain][key] = value;
  }
}

// ── Build endpoint index and registry types ───────────────────────────────────

const openapiDocs = discover(specDir, 'openapi').map(loadDoc);
const endpointIndex = extract(openapiDocs, 'relationships');

// The API reference has a page per API, and a ruleset's endpoint is in the
// rules API, not the domain's own — so the page is found, not assumed from
// the domain.
const apiPageFor = (domain, { path, method }) => {
  const doc = openapiDocs.find((d) =>
    d.content?.info?.['x-domain'] === domain && d.content?.paths?.[path]?.[method]);
  return doc ? doc.api : domain;
};
const fileMap = contractFileMap(specDir);

// ── Copy browser bundle ───────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const bundleSrc = require.resolve('@codeforamerica/blueprint-rules-engine/browser');
copyFileSync(bundleSrc, join(outputDir, 'rules-engine.js'));

// ── Generate per-ruleset pages ────────────────────────────────────────────────

console.log(`Generating rules docs for ${graphFiles.length} graph(s)...`);

const allRulesets = [];
for (const graphFile of graphFiles) {
  const graph = load(readFileSync(graphFile, 'utf8'));
  if (!graph?.ruleset || !graph?.domain) continue;

  const { domain, ruleset: rulesetName } = graph;

  // Pull annotations for this specific ruleset: strip "{rulesetName}." prefix
  const domainAnnot = annotationsByDomain[domain] ?? {};
  const annotations = {};
  for (const [key, value] of Object.entries(domainAnnot)) {
    if (key.startsWith(`${rulesetName}.`)) {
      annotations[key.slice(rulesetName.length + 1)] = value;
    }
  }

  const examples = examplesByDomainRuleset[domain]?.[rulesetName] ?? [];
  const rulesetInputs = rulesetInputsByDomainRuleset[domain]?.[rulesetName] ?? {};
  const slug = `${domain}-${rulesetName}`;
  const endpoint = endpointIndex.get(`ruleset:${domain}:${rulesetName}`);
  const endpointInfo = endpoint && { ...endpoint, page: apiPageFor(domain, endpoint) };
  // The registries this domain's annotations cite, each its own domain's.
  const cited = citedRegistries(domain, fileMap);
  const citedEntries = Object.fromEntries([...cited].map(([field, from]) => [field, registries[from]?.[field] ?? {}]));
  const html = generateRulesetHtml(graph, annotations, citedEntries, examples, rulesetInputs, { hubHref, outputDir, endpointInfo, registryDomains: cited });
  writeFileSync(join(outputDir, `${slug}.html`), html);
  allRulesets.push({ domain, rulesetName, slug });
  console.log(`  ✓ ${domain}/${rulesetName}`);
}

generateIndexHtml(allRulesets, outputDir, hubHref);
console.log('Done.');
} // end build()

// CLI entry point
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flags = scriptFlags('Usage: node build.js --content=<path> [--spec=<path>]', { required: ['content'] });
  build({ contentDir: flags.content, specDir: flags.spec });
}
