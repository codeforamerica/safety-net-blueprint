/**
 * rules-docs/build.js
 *
 * Finds the *-graph.yaml documents of the built contracts,
 * matches annotation and policy files by domain, and generates per-ruleset
 * HTML pages plus an index into <contentDir>/rules-docs/.
 *
 * Also copies the blueprint-rules-engine browser bundle (dist/browser.js)
 * into the output directory as rules-engine.js, so ruleset pages can load
 * it with a relative <script> tag — no server required.
 */

import { readdirSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { extract } from '@codeforamerica/blueprint-core';
import { citedRegistries } from '../annotations.js';
import { generateRulesetHtml, generateIndexHtml } from './generate-html.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[] }} opts -
 *   docs: the build
 */
export function build({ contentDir, docs }) {
const outputDir  = join(contentDir, 'rules-docs');
const hubHref    = relative(outputDir, join(contentDir, 'index.html'));

mkdirSync(outputDir, { recursive: true });
readdirSync(outputDir).filter(f => f.endsWith('.html') || f === 'rules-engine.js')
  .forEach(f => rmSync(join(outputDir, f)));

// ── Find graph documents ──────────────────────────────────────────────────────

/** The set's documents whose path ends with a suffix, each as its content. */
const contentsEndingWith = (suffix) => docs.filter((doc) => doc.relativePath?.endsWith(suffix)).map((doc) => doc.content);
const graphFiles = contentsEndingWith('-graph.yaml');

// Return, never exit. This runs as one call inside build.js, so ending the
// process here ended the whole explorer build — and with status 0, so every
// caller recorded a success. Everything ordered after this tool (the event
// catalog, the API reference and the hub itself) went
// unwritten for five weeks while preflight stayed green.
if (!graphFiles.length) {
  console.error('No *-graph.yaml files found — skipping rules-docs');
  return { skipped: 'no rule graphs in the contract set' };
}

// ── Load registries, keyed by domain, then type, then entry id ───────────────
// Any registry type is picked up; nothing here names one. A registry is a
// domain's list, so two domains can each have one of a type.

const registries = {};
for (const doc of docs.map((d) => d.content)) {
  if (!doc?.type || !doc.domain || typeof doc.entries !== 'object') continue;
  const byType = (registries[doc.domain] ??= {});
  byType[doc.type] = { ...(byType[doc.type] ?? {}), ...doc.entries };
}

// ── Load ruleset input schemas (for placeholder detection) ────────────────────
// Finds *-rules.yaml files and indexes ruleset.inputs by domain → ruleset.

const RULES_SCHEMA = 'rules-schema.yaml';
const rulesetInputsByDomainRuleset = {};
for (const doc of contentsEndingWith('-rules.yaml')) {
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
for (const doc of contentsEndingWith('-rules-examples.yaml')) {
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
for (const doc of contentsEndingWith('-annotations.yaml')) {
  const domain = doc?.domain;
  if (!domain) continue;
  if (!annotationsByDomain[domain]) annotationsByDomain[domain] = {};
  for (const [key, value] of Object.entries(doc.facts ?? {})) {
    annotationsByDomain[domain][key] = value;
  }
}

// ── Build endpoint index and registry types ───────────────────────────────────

const openapiDocs = docs.filter((doc) => doc.type === 'openapi');
const endpointIndex = extract(openapiDocs, 'relationships');

// The API reference has a page per domain, with all of its documents, the
// rules document among them.
const apiPageFor = (domain) => domain;
const fileMap = new Map(docs.map((doc) => [doc.path, doc]));

// ── Copy browser bundle ───────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const bundleSrc = require.resolve('@codeforamerica/blueprint-rules-engine/browser');
copyFileSync(bundleSrc, join(outputDir, 'rules-engine.js'));

// ── Generate per-ruleset pages ────────────────────────────────────────────────

console.error(`Generating rules docs for ${graphFiles.length} graph(s)...`);

const allRulesets = [];
for (const graph of graphFiles) {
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
  console.error(`  ✓ ${domain}/${rulesetName}`);
}

generateIndexHtml(allRulesets, outputDir, hubHref);
console.error('Done.');
} // end build()
