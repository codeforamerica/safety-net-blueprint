/**
 * Validate a document set.
 *
 * Takes the whole collection because some checks are inherently cross-file:
 * a state machine's `call:` targets and `$variable.field` references are
 * checked against schemas and endpoints declared in other documents.
 *
 * Every contract type is either validated or explicitly reported as having no
 * validator. Nothing passes silently — a type this function does not know how
 * to check produces a diagnostic saying so, rather than an empty error list
 * that reads as success.
 */

import { validateSpec as validateApiPatterns } from './validator/pattern-validator.js';
import { validateWithinFile, validateCrossArtifact, evaluateErrors } from './validator/state-machine-validator.js';
import { validateRulesDoc } from './validator/rules-validator.js';
import {
  buildResourceSchemaIndex,
  validateBindFields,
  validateFieldsArrays,
  validateResourceNames,
  validateEditableKeys,
  validateSortableConfig,
  validateFlattenAndLinks,
  buildItemGetIndex,
} from './compositions.js';
import { validateEvents, channelNameErrors } from './validator/event-validator.js';
import { validateSlaTypeFields, validateMetricFields, validateCompositionFilters, validateDerivedFields } from './validator/field-reference-validator.js';
import { jsonLogicExpressions } from './validator/json-logic-validator.js';
import { inlineExampleErrors } from './validator/example-validator.js';
import { validateAnnotations } from './validator/annotation-validator.js';
import { validateSchemas } from './validator/json-schema-validator.js';
import { stemOf, isDeprecated, isReservedResource, requiresDomain, definedDomains, CONTRACT_TYPES, extendedType, EXTENDABLE } from './contract-types.js';
import { indexByRelativePath, followRef, isRemoteRef, pointerInto, splitRef } from './ref-lookup.js';
import {
  buildSchemaIndex,
  buildCollectionIndex,
  buildChannelIndex,
  buildCollectionPropertyIndex,
  buildSpecsByDomain,
  buildActionIndex,
  buildStateIndex,
  buildGraphIndex,
  buildRegistryEntryIndex,
} from './indexes.js';
import { schemasDir, baseContractsDir } from './paths.js';
import { governedResource } from './attachment.js';
import { FRAMEWORK, docIn } from './manifest.js';
import { extensionErrors } from './validator/extension-validator.js';
import { validatorFindings } from './validator/validators.js';
import { definitionCheck } from './validator/definitions.js';
import { at, pointer, indexIn } from './validator/pointer.js';
import { readConfigs, CONFIG_METADATA_KEYS, inheritedOf } from './contract-readers.js';
import { validateArazzo } from './validator/arazzo-validator.js';
import { readOperations } from './operations.js';
import { eventsAsyncapis } from './generate.js';
import { readYaml } from './load.js';
import { readdirSync, readFileSync } from 'fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { join } from 'path';
import { valueList } from './schema-values.js';

/**
 * Contract types with no validator of their own.
 *
 * Structural correctness for these comes from JSON Schema validation via their
 * `$schema` declaration, which runs upstream. They are listed explicitly so
 * that a type missing from both places surfaces as a gap instead of passing.
 */
const SCHEMA_VALIDATED_ONLY = new Set([
  'schema', 'components', 'registry',
  'overlay', 'rules-examples', 'graph', 'package', 'custom',
]);

/** The types whose documents carried a `version:`, which is now refused (version-removed). */
const VERSIONED = new Set(['annotations', 'compositions', 'config', 'metrics', 'registry', 'sla-types', 'state-machine']);

/**
 * Types checked by a tool outside this function.
 *
 * Mock data is example values, not a contract — the mock server validates it
 * against the schemas it seeds, which is a different question from whether
 * the document is well formed. Listed so the check below still refuses to
 * pass a type nobody validates.
 */
const VALIDATED_ELSEWHERE = new Map([
  ['mock-data', 'the mock server, which checks it as it seeds'],
]);

/**
 * @param {import('../types.js').Doc[]} docs
 * @returns {import('../types.js').ValidationResult}
 */
export function validate(docs) {
  // relativePath is what lets an external $ref be resolved relative to the
  // document that declares it. Without it a schema composed via allOf of a
  // sibling file looks like it has no properties at all.
  const yamlFiles = docs.map((doc) => ({
    relativePath: doc.relativePath ?? doc.path,
    url: doc.url,
    filePath: doc.path,
    spec: doc.content,
  }));

  // The set itself, so a cross-file $ref resolves by naming a document rather
  // than by being read off disk.
  const byRelativePath = indexByRelativePath(yamlFiles);

  const schemaIndex = buildSchemaIndex(docs);
  const collectionIndex = buildCollectionIndex(docs);
  const events = eventIndex(docs);

  const context = {
    docs,
    // Computed once, and only when the set has scenarios, or state machines
    // calling operations, to check.
    operations: readOperations(docs),
    definedDomains: definedDomains(docs),
    byRelativePath,
    // What each x- extension may hold: the set's copy, overlays applied, or core's.
    extensions: docIn(docs, FRAMEWORK, 'defs/extensions.yaml')?.content ?? frameworkExtensions(),
    // The URL prefix the framework's blueprint.yaml gives its files, when the set has it.
    frameworkUrl: docs.find((doc) => doc.type === 'package' && doc.package === FRAMEWORK)?.content?.url ?? null,
    // A $ref to a URL names the file a package gives that URL, or a schema
    // in the set or shipped with core by its $id, as JSON Schema resolves one.
    byUrl: new Map([
      ...shippedSchemas(),
      ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, doc.content]),
      ...docs.filter((doc) => doc.url).map((doc) => [doc.url, doc.content]),
    ]),
    // The same, with where each document is, for following refs out of it.
    docsByUrl: new Map([
      ...docs.filter((doc) => typeof doc.content?.$id === 'string').map((doc) => [doc.content.$id, { content: doc.content, relativePath: doc.relativePath }]),
      ...docs.filter((doc) => doc.url).map((doc) => [doc.url, { content: doc.content, relativePath: doc.relativePath }]),
    ]),
    schemaIndex,
    collectionIndex,
    collectionProperties: buildCollectionPropertyIndex(collectionIndex, schemaIndex),
    domainSchemas: buildDomainSchemaIndex(docs),
    resourceSchemaIndex: buildResourceSchemaIndex(yamlFiles),
    itemGetIndex: buildItemGetIndex(yamlFiles),
    validRoles: findRoleTypeEnum(docs),
    // Schema conformance is checked for the whole set at once, because AJV
    // needs every document registered before any can be validated against a
    // sibling's $id. Results are indexed so each document collects its own.
    schemaConformance: new Map([...schemaConformanceByPath(yamlFiles), ...openApiConformance(docs)]),
    channels: events.channels,
    generatedEvents: events.generated,
    generatedDocs: events.generatedDocs,
    declaredEvents: events.declared,
    // For checking event names, which start with one of them.
    domains: new Set(docs.map((doc) => doc.domain).filter(Boolean)),
    annotations: {
      specsByDomain: buildSpecsByDomain(docs),
      byRelativePath,
      actions: buildActionIndex(docs),
      states: buildStateIndex(docs),
      channels: events.channels.all,
      graphs: buildGraphIndex(docs),
      registryEntryIds: buildRegistryEntryIndex(docs),
    },
  };

  // Checks across the set, core's and each installed package's, against what
  // a validator returns as the set has it, overlays applied, or core's.
  const validatorDefinitions = docIn(docs, FRAMEWORK, 'defs/validators.yaml')?.content ?? frameworkValidators();
  const across = validatorFindings(docs, validatorDefinitions);

  const results = docs.map((doc) => {
    const { errors, warnings } = validateDoc(doc, context);
    errors.push(...(across.errors.get(doc.path) ?? []));
    warnings.push(...(across.warnings.get(doc.path) ?? []));
    return {
      path: doc.path,
      type: doc.type,
      ok: errors.length === 0,
      // Some checks leave out a rule or a path. Normalizing here means a
      // caller can rely on every finding having both.
      errors: errors.map((finding) => normalize(finding, doc)),
      warnings: warnings.map((finding) => normalize(finding, doc)),
    };
  });

  // Every finding is a Finding, as a package's validator must return one: its
  // path the document's, then a JSON Pointer into it. One of core's that
  // isn't is a bug in core.
  const isFinding = definitionCheck(validatorDefinitions, 'Finding');
  const malformed = results.flatMap((r) => [...r.errors, ...r.warnings]
    // A package's rule is checked as its validator wrote it, without the package's name.
    .filter((finding) => !isFinding({ ...finding, rule: finding.rule.replace(/^(@[^/]+\/)?[^/@]+\/(?=[^/]+$)/, '') })
      || finding.path.split('#')[0] !== r.path)
    .map((finding) => `${finding.rule} at ${finding.path}`));
  if (malformed.length > 0) {
    throw new Error(`validate reported findings that aren't Findings (defs/validators.yaml), each with the document's path and a JSON Pointer: ${malformed.join(', ')}`);
  }

  return {
    ok: results.every((r) => r.ok),
    results,
    report: formatReport(results),
  };
}

/**
 * The schemas among the framework's contracts that declare an $id, such as
 * defs/enums.yaml, which core's validation schemas refer to. A set has
 * them as documents, overlays applied, and those win; these are for a set
 * that doesn't. Read once.
 */
let framework;
function frameworkSchemas() {
  framework ??= readdirSync(baseContractsDir, { recursive: true })
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => readYaml(join(baseContractsDir, name)))
    .filter((schema) => typeof schema?.$id === 'string');
  return framework;
}

/** The framework's definitions of its x- extensions, for a set that doesn't have them. Read once. */
let extensions;
function frameworkExtensions() {
  extensions ??= readYaml(join(baseContractsDir, 'defs/extensions.yaml'));
  return extensions;
}

/** What a package's validator is given and returns, for a set that doesn't have the definitions. Read once. */
let validators;
function frameworkValidators() {
  validators ??= readYaml(join(baseContractsDir, 'defs/validators.yaml'));
  return validators;
}

/**
 * The OpenAPI Initiative's JSON Schema for OpenAPI 3.1 documents, vendored
 * byte for byte (src/vendor/README.md), compiled once.
 *
 * Ajv 8 resolves `$dynamicRef` wrongly: given the schema as published, even
 * `{ type: object }` as a response's schema fails. So its four
 * `$dynamicRef: "#meta"` are compiled as `$ref: "#/$defs/schema"`, which
 * means the same thing in this schema, since nothing in it extends the
 * `meta` anchor. The file stays as published.
 */
let openApi;
function openApiSchema() {
  if (!openApi) {
    const published = readFileSync(new URL('./vendor/openapi-3.1-schema.json', import.meta.url), 'utf8');
    const schema = JSON.parse(published.replaceAll('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"'));
    const ajv = new Ajv2020({ strict: false, allErrors: true, logger: false });
    addFormats(ajv);
    openApi = { id: schema.$id, check: ajv.compile(schema) };
  }
  return openApi;
}

/**
 * Every OpenAPI document checked against the OpenAPI 3.1 schema, as other
 * contracts are against theirs, by the same rule: an OpenAPI document names no
 * `$schema`, so it's found by its type.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, { errors: object[], warnings: object[] }>} By relative path
 */
function openApiConformance(docs) {
  const { id, check } = openApiSchema();
  const byPath = new Map();
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    if (check(doc.content)) continue;
    const relativePath = doc.relativePath ?? doc.path;
    byPath.set(relativePath, {
      errors: check.errors.map((error) => ({
        rule: 'schema-conformance',
        message: error.instancePath ? `${error.instancePath} ${error.message} (against ${id})` : `${error.message} (against ${id})`,
        path: error.instancePath ? `${relativePath}#${error.instancePath}` : relativePath,
      })),
      warnings: [],
    });
  }
  return byPath;
}

/** The JSON Schemas core ships, `schemas/`, by their $id. Read once. */
let shipped;
function shippedSchemas() {
  shipped ??= readdirSync(schemasDir)
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => readYaml(join(schemasDir, name)))
    .filter((schema) => typeof schema?.$id === 'string')
    .map((schema) => [schema.$id, schema]);
  return shipped;
}

/**
 * Check every document declaring a `$schema` against the schema it names.
 *
 * Run once for the set: AJV needs all documents registered before any is
 * validated, so that a document extended by an overlay wins over the base
 * version of the same `$id`. Core's own bundled validation schemas are added
 * after them.
 *
 * @param {{ relativePath: string, url: string|null, spec: object }[]} yamlFiles
 * @returns {Map<string, { rule: string, message: string, path: string }[]>}
 */
function schemaConformanceByPath(yamlFiles) {
  const byPath = new Map();
  const { results } = validateSchemas(yamlFiles, { schemas: [...shippedSchemas().map(([, schema]) => schema), ...frameworkSchemas()] });

  for (const result of results) {
    // The schema could not be compiled, so conformance was not checked. This
    // happens when a document's refs have been rewritten for output and no
    // longer resolve — conformance belongs earlier in the pipeline, while
    // canonical URIs are intact. Reported so it is visible, not as a defect
    // in the document.
    if (result.uncheckable) {
      byPath.set(result.relativePath, {
        errors: [],
        warnings: [{
          rule: 'schema-conformance-unchecked',
          message: `Not checked against ${result.schemaRef}: ${result.uncheckable}`,
          path: result.relativePath,
        }],
      });
      continue;
    }

    if (result.valid) continue;

    byPath.set(result.relativePath, {
      errors: (result.errors ?? []).map((error) => ({
        rule: 'schema-conformance',
        message: error.instancePath
          ? `${error.instancePath} ${error.message} (against ${result.schemaRef})`
          : `${error.message} (against ${result.schemaRef})`,
        path: error.instancePath ? `${result.relativePath}#${error.instancePath}` : result.relativePath,
      })),
      warnings: [],
    });
  }

  return byPath;
}

/**
 * Fragment refs that point nowhere within their own document.
 *
 * Catches a document made internally inconsistent by a rewrite — a `$ref`
 * moved from `#/$defs/X` to `#/components/schemas/X` without the definition
 * moving with it. External refs are another document's problem and are left
 * to the checks that can see it.
 *
 * Overlays are exempt: they reference their target spec's components by
 * design and are not self-contained.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function brokenFragmentRefs(doc) {
  if (doc.type === 'overlay') return [];

  return doc.refs
    .filter((ref) => ref.resolved === false)
    .map((ref) => ({
      rule: 'unresolved-fragment-ref',
      message: `$ref "${ref.ref}" does not resolve within this document.`,
      path: `${doc.path}#${ref.pointer}`,
    }));
}

/**
 * External refs that name no document in the set.
 *
 * The companion to `brokenFragmentRefs`, which says external refs are left to
 * "the checks that can see it" — this is that check, now that the whole set is
 * in hand. A `$ref` is a contract naming another document by path; if the
 * document is not there, the contract is broken, and nothing downstream says
 * so. Fifty-six such refs sat in this repo's AsyncAPI documents unnoticed
 * because no pass ever followed a ref in an AsyncAPI file.
 *
 * A `$ref` to an `https://` URL names the file a package gives that URL — the
 * framework's, or one of the packages the set uses — or a schema with that
 * `$id`. A URL no file has means a package isn't installed, or the set was
 * given as a folder rather than its `blueprint.yaml`, so its packages weren't
 * read.
 *
 * Overlays are exempt for the same reason as fragment refs — they reference
 * their target spec by design and are not self-contained.
 *
 * @param {import('../types.js').Doc} doc
 * @param {Map<string, *>} byRelativePath - The set
 * @param {Map<string, *>} byUrl - The set's documents by their URL
 * @param {string|null} frameworkUrl - The framework's URL prefix, from its blueprint.yaml
 * @returns {{ rule: string, message: string, path: string }[]}
 */
/**
 * Where a framework file named by its old URL is now: under the framework's
 * prefix, with its shared schemas, once in schemas/, now in defs/.
 */
function movedTo(oldUrl, frameworkUrl, byUrl) {
  const path = oldUrl.slice(OLD_FRAMEWORK_URL.length);
  return [path, path.replace(/^schemas\//, 'defs/')].map((p) => frameworkUrl + p).find((url) => byUrl.has(url)) ?? null;
}

/** Where an OpenAPI document still has `x-visibility`: on its info, or an operation. */
function xVisibilityIn(content) {
  const found = [];
  if (content?.info?.['x-visibility'] !== undefined) found.push('/info/x-visibility');
  for (const [path, item] of Object.entries(content?.paths ?? {})) {
    for (const [method, operation] of Object.entries(item ?? {})) {
      if (operation && typeof operation === 'object' && operation['x-visibility'] !== undefined) {
        found.push(`/paths/${path.replace(/~/g, '~0').replace(/\//g, '~1')}/${method}/x-visibility`);
      }
    }
  }
  return found;
}

/**
 * A package's schema extending one of the framework's that a package can't
 * shape: only a kind of registry or a domain's config (EXTENDABLE). The
 * framework reads the others field by field, so a package writes a schema of
 * its own, whose contracts are custom.
 *
 * @param {import('../types.js').Doc} doc
 * @param {{ byUrl: Map<string, *>, frameworkUrl: string|null }} context
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function unsupportedExtension(doc, { byUrl, frameworkUrl }) {
  if (doc.type !== 'schema' || !doc.url || doc.package === FRAMEWORK) return [];
  const type = extendedType(doc.url, (url) => byUrl.get(url), frameworkUrl);
  if (!type || EXTENDABLE.has(type)) return [];
  return [{
    rule: 'extends-unsupported',
    message: `This schema extends the framework's ${type} schema. A package can extend only a registry's or a config's schema, ` +
      'whose entries the framework leaves open; for another kind of contract, write a schema of its own, which makes its contracts custom.',
    path: doc.path,
  }];
}

/** The URL prefix the framework's files had before its blueprint.yaml gave the one they have. */
const OLD_FRAMEWORK_URL = 'https://blueprint.codeforamerica.org/base/';

function brokenExternalRefs(doc, byRelativePath, byUrl, frameworkUrl) {
  if (doc.type === 'overlay') return [];

  const errors = [];
  for (const ref of doc.refs) {
    const literal = ref.ref;
    if (!ref.external || !ref.file) continue;
    const hash = literal.indexOf('#');
    let missing;
    if (isRemoteRef(ref.file)) {
      const content = byUrl.get(ref.file);
      if (content === undefined && frameworkUrl && ref.file.startsWith(OLD_FRAMEWORK_URL) && movedTo(ref.file, frameworkUrl, byUrl)) {
        const now = movedTo(ref.file, frameworkUrl, byUrl) + literal.slice(ref.file.length);
        missing = `$ref "${literal}" uses the framework's old URL. Its files are now under ${frameworkUrl}: use "${now}".`;
      } else if (content === undefined) {
        missing = `$ref "${literal}" names no file in the contract set or the packages it uses.`;
      } else if (pointerInto(content, splitRef(literal).pointer) === undefined) {
        missing = `$ref "${literal}" names ${ref.file}, which has nothing at ${literal.slice(hash)}.`;
      }
    } else if (followRef(literal, byRelativePath, doc.relativePath) === null) {
      // The document may be there with nothing at the part after #.
      missing = followRef(ref.file, byRelativePath, doc.relativePath) === null
        ? `$ref "${literal}" names no document in the contract set. Check the path — it is resolved relative to this document's directory.`
        : `$ref "${literal}" names ${ref.file}, which has nothing at ${literal.slice(hash)}.`;
    }
    if (missing) errors.push({ rule: 'unresolved-external-ref', message: missing, path: `${doc.path}#${ref.pointer}` });
  }
  return errors;
}

/**
 * `x-relationship.resource` values naming no schema in the set.
 *
 * `relationships.js:793` already notices these, but only as a warning emitted
 * during `resolve`, which is why five of them survived in
 * `document-management-openapi.yaml` from before #447 was filed until it was
 * fixed. A relationship whose resource does not resolve is inert: no transform
 * is applied, the field stays a bare scalar, and generation proceeds. That is
 * the same shape of failure as an unresolvable `$ref`, so it gets the same
 * treatment.
 *
 * The predicate is deliberately identical to the one in `relationships.js`,
 * reserved values and all — this escalates an existing warning rather than
 * introducing a stricter rule, so it cannot flag anything that was not already
 * being reported.
 *
 * @param {import('../types.js').Doc} doc
 * @param {import('./indexes.js').SchemaIndex} schemaIndex - Schemas by context and name
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function unresolvedRelationshipResources(doc, schemaIndex) {
  const findings = [];

  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}${pointer(i)}`));
      return;
    }

    const resource = node['x-relationship']?.resource;
    // A relationship names its resource's context when it's another's.
    const context = node['x-relationship']?.domain ?? doc.domain ?? null;
    if (resource && !isReservedResource(resource) && !schemaIndex.has(context, resource)) {
      findings.push({
        rule: 'unresolved-relationship-resource',
        message:
          `x-relationship.resource "${resource}" names no schema in ${context ?? 'the contract set'}, ` +
          `so the relationship is inert. Use the schema name in PascalCase; ` +
          `cross-domain references name the domain separately.`,
        path,
      });
    }

    for (const [key, value] of Object.entries(node)) {
      if (key !== 'x-relationship') walk(value, `${path}${pointer(key)}`);
    }
  };

  walk(doc.content, `${doc.path}#`);
  return findings;
}

/**
 * Writable id fields that never say what they point at.
 *
 * A field named `…Id` holding a uuid is a link to another record, and only
 * `x-relationship` says which. Without it, nothing can follow the link: the
 * resolver adds no `links`, the mock cannot check the record exists, and a
 * service reading the contracts has to keep its own list of foreign keys —
 * which is what the transcript analysis experiment did (#481).
 *
 * A uuid is the test because every declared relationship in the blueprint is
 * one, while the ids that point outside it — a shipping carrier's tracking
 * number, a timer key — are plain strings. Fields nobody writes are skipped:
 * `readOnly` and `x-derived` ones are set by the server, such as `userId` on
 * the users API, an alias for the record's own id. Overlays are skipped too;
 * what they add is checked once resolved, where the whole field is visible.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function undeclaredRelationships(doc) {
  if (doc.type === 'overlay') return [];
  const findings = [];

  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}${pointer(i)}`));
      return;
    }

    const properties = node.properties;
    if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
      for (const [name, field] of Object.entries(properties)) {
        if (!/Id$/.test(name) || !field || typeof field !== 'object') continue;
        if (field.format !== 'uuid' || field.readOnly || field['x-derived'] || field['x-relationship']) continue;
        findings.push({
          rule: 'id-without-relationship',
          message:
            `"${name}" holds a uuid but declares no x-relationship, so nothing can follow it ` +
            `or check that the record it names exists. Add x-relationship with the schema it ` +
            `points at, or "External" if it names something outside the contract set.`,
          path: `${path}${pointer('properties', name)}`,
        });
      }
    }

    for (const [key, value] of Object.entries(node)) {
      if (key !== 'examples' && key !== 'example') walk(value, `${path}${pointer(key)}`);
    }
  };

  walk(doc.content, `${doc.path}#`);
  return findings;
}

/**
 * Give every finding the same shape: { rule, message, path }.
 *
 * `rule` falls back to the contract type, so a finding from a validator that
 * does not name its rules is still groupable rather than showing as undefined.
 * `path` falls back to the document's, and a path given within the set,
 * `relativePath`, is given as the document's.
 *
 * @param {{ rule?: string, message: string, path?: string }} finding
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }}
 */
function normalize(finding, doc) {
  return {
    rule: finding.rule ?? `${doc.type}-validation`,
    message: finding.message,
    path: pathOf(finding.path, doc),
  };
}

/** For a check that says where it found something only as a pointer: the document's path before it. */
function inDoc(doc) {
  return (finding) => ({ ...finding, path: `${doc.path}#${finding.path}` });
}

/** A finding's path as the document's path, for one given within the set or not at all. */
function pathOf(path, doc) {
  if (path === undefined || path === null) return doc.path;
  if (doc.relativePath && doc.relativePath !== doc.path) {
    if (path === doc.relativePath) return doc.path;
    if (path.startsWith(`${doc.relativePath}#`)) return doc.path + path.slice(doc.relativePath.length);
  }
  return path;
}

/**
 * Group schema names by the domain that declares them.
 *
 * Pattern checks resolve a `$ref` against every schema in the same domain, not
 * only the ones in the file being checked — schemas are split across specs
 * within a domain.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, Set<string>>}
 */
function buildDomainSchemaIndex(docs) {
  const index = new Map();

  for (const doc of docs) {
    if (doc.type !== 'openapi') continue;
    const domain = doc.content?.info?.['x-domain'];
    if (!domain) continue;

    if (!index.has(domain)) index.set(domain, new Set());
    const names = index.get(domain);
    for (const name of Object.keys(doc.content.components?.schemas ?? {})) names.add(name);
  }

  return index;
}

/**
 * Find the RoleType enum that defines which actor roles a state machine may name.
 *
 * Returns null when no document declares it, rather than falling back to a
 * built-in list — validating roles against the wrong vocabulary would report
 * confident nonsense. The caller turns a null into an explicit diagnostic.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Set<string>|null}
 */
function findRoleTypeEnum(docs) {
  for (const doc of docs) {
    const values = valueList(doc.content?.$defs?.RoleType);
    if (Array.isArray(values) && values.length > 0) return new Set(values);
  }
  return null;
}

/**
 * Run the checks that apply to one document's type.
 *
 * @param {import('../types.js').Doc} doc
 * @param {{ schemaIndex: Map, collectionIndex: Map, domainSchemas: Map, validRoles: Set|null, byRelativePath: Map }} context
 * @returns {{ errors: object[], warnings: object[] }}
 */
/**
 * An operation that advertises `?sort=` but never says what may be sorted.
 *
 * Sorting is gated on `x-sortable`, which carries the allowlist of fields and
 * the default order. Declaring the `sort` parameter without it produces a
 * contract that advertises sorting and a server that answers
 * `400 INVALID_SORT_FIELD` — two declarations about the same capability,
 * disagreeing, with nothing to catch it. That is exactly how it was found:
 * by typing `?sort=createdAt` into a demo and getting a 400.
 *
 * A warning rather than an error because a list route backed by a composition
 * takes its sort configuration from the composition's section instead, and
 * this cannot see across documents to tell which is which. Narrowing it to an
 * error wants that cross-check first.
 */
function sortDeclaredWithoutAllowlist(doc) {
  const findings = [];
  for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
    for (const [method, operation] of Object.entries(item ?? {})) {
      if (!/^(get|post)$/.test(method) || !operation || typeof operation !== 'object') continue;
      if (operation['x-sortable']) continue;

      const declaresSort = (operation.parameters ?? []).some((parameter) => (
        parameter?.name === 'sort'
        || (typeof parameter?.$ref === 'string' && /\bSortParam\b/.test(parameter.$ref))
      ));
      if (!declaresSort) continue;

      findings.push({
        rule: 'sort-without-x-sortable',
        severity: 'warning',
        message:
          `${method.toUpperCase()} ${path} declares a sort parameter but no x-sortable, `
          + 'so the server will reject every ?sort= it advertises. Add x-sortable with the '
          + 'fields that may be sorted, or drop the parameter.',
        path: doc.path,
      });
    }
  }
  return findings;
}

/** What a document whose model can't be built is, for the message, by type. */
const MODELED = { openapi: 'an OpenAPI document', 'state-machine': 'a state machine' };

/**
 * An OpenAPI document or a state machine whose content can't be read as one:
 * its `model` is null, which for these types means it couldn't be built, so
 * nothing that reads the model (routes, events, the mock) can use it. The
 * file is still loaded, so the rest of the run reports everything else.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function unreadableModel(doc) {
  if (!MODELED[doc.type] || doc.model !== null) return [];
  return [{
    rule: 'unreadable-model',
    message: `This file's content can't be read as ${MODELED[doc.type]}, so nothing that reads it can use it. Fix the errors its schema reports.`,
    path: doc.path,
  }];
}

/** The types that declare their domain in `info.x-domain`; the rest, a top-level `domain`. */
const INFO_DOMAIN = new Set(['openapi', 'asyncapi', 'arazzo']);

/**
 * A document of a type that always belongs to a domain, declaring none.
 *
 * Nothing infers a domain any more — not the folder, the filename or the
 * Domain enum — so a document that does not say which domain it belongs to
 * belongs to none, and every route, event and seed record it carries would be
 * filed nowhere.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function missingDomain(doc) {
  if (!requiresDomain(doc) || doc.domain || isDeprecated(doc.content)) return [];
  const where = INFO_DOMAIN.has(doc.type) ? '`info.x-domain`' : 'a top-level `domain`';
  return [{
    rule: 'missing-domain',
    message: `A ${doc.type} document belongs to a domain, and this one declares none. Add ${where}.`,
    path: doc.path,
  }];
}

/**
 * An `info.x-api` on a document that isn't an API's: only an OpenAPI or
 * AsyncAPI document belongs to an API. Its name, lower case with dashes, is
 * checked against its definition (base-contracts/defs/extensions.yaml).
 */
function badApiName(doc) {
  const declared = doc.content?.info?.['x-api'];
  if (declared === undefined) return [];
  if (doc.type !== 'openapi' && doc.type !== 'asyncapi') {
    return [{ rule: 'invalid-api-name', message: `Only an OpenAPI or AsyncAPI document belongs to an API; a ${doc.type} document declares no \`info.x-api\`.`, path: doc.path }];
  }
  return [];
}

/**
 * A document attaching to a domain that nothing defines.
 *
 * A domain exists because an OpenAPI, AsyncAPI or rules document declares it;
 * every other document — a state machine, mock data, annotations, config —
 * attaches to one of those. Attaching to a domain nothing defines is almost
 * always a typo, which would otherwise start a domain of its own and quietly
 * split the one meant. A set that defines no domain at all is not checked.
 *
 * @param {import('../types.js').Doc} doc
 * @param {string[]} defined
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function undefinedDomain(doc, defined) {
  if (defined.length === 0 || !doc.domain || CONTRACT_TYPES[doc.type]?.definesDomain) return [];
  if (defined.includes(doc.domain) || isDeprecated(doc.content)) return [];
  return [{
    rule: 'undefined-domain',
    message: `Declares domain "${doc.domain}", which no OpenAPI, AsyncAPI or rules document declares. ` +
      `Defined: ${defined.join(', ')}. Fix the name, or define the domain.`,
    path: doc.path,
  }];
}

/**
 * Resources a machine governs that are neither its own object nor nested under it.
 *
 * A machine's guards run with `object` its own record, found from the path of
 * the resource being created — so a resource it governs has to sit under that
 * record's item path, at any depth, or there is no record to guard with. Its
 * own object is the exception: creating one is guarded with no record yet.
 *
 * @param {import('../types.js').Doc} doc - A state machine document
 * @param {import('../types.js').Doc[]} docs
 * @returns {object[]}
 */
function resourcesNotNested(doc, docs) {
  const errors = [];
  for (const machine of doc.content?.machines ?? []) {
    const names = Object.keys(machine.resources ?? {});
    if (names.length === 0) continue;

    let governed;
    try {
      governed = governedResource(docs, doc.content.domain, machine.object);
    } catch {
      continue; // Two resources named for the object: reported where attachment is decided.
    }

    const nested = new Set();
    const byCollection = new Map((governed?.api.model?.resources ?? []).map((r) => [r.paths.collection, r]));
    const walk = (resource) => {
      for (const child of resource.children.map((path) => byCollection.get(path))) {
        if (child.name) nested.add(child.name);
        walk(child);
      }
    };
    if (governed) walk(governed.resource);

    for (const name of names.filter((n) => n !== machine.object && !nested.has(n))) {
      errors.push({
        rule: 'resource-not-nested',
        message: `The ${machine.object} machine governs "${name}", which is not a resource nested under ` +
          `${machine.object}` + (nested.size ? ` (nested: ${[...nested].join(', ')})` : ', which has none') +
          '. A machine guards only its own object and the resources under it.',
        path: at(doc, 'machines', indexIn(doc.content.machines, (m) => m === machine || m.object === machine.object, machine.object), 'resources'),
      });
    }
  }
  return errors;
}

/**
 * Catalogs that seed no resource, or one that cannot say where a record came from.
 *
 * A catalog names the resource its entries are. A name no OpenAPI document of
 * the domain serves is almost always a typo, and its entries would be seeded
 * nowhere. And the seeded records carry `source`, so the resource's schema
 * has to declare it, or responses carry a field the contract never mentions.
 *
 * @param {import('../types.js').Doc} doc - A config document
 * @param {import('../types.js').Doc[]} docs
 * @param {Map<string, { properties: Map<string, object> }>} schemaIndex
 * @returns {object[]}
 */
function configCatalogs(doc, docs, schemaIndex) {
  const errors = [];
  // Anything past the envelope is a catalog. One in another shape — a bare
  // list, as catalogs once were — would otherwise seed nothing, silently.
  for (const [key, value] of Object.entries(doc.content ?? {})) {
    if (CONFIG_METADATA_KEYS.has(key)) continue;
    if (typeof value?.resource !== 'string' || !Array.isArray(value?.entries)) {
      errors.push({
        rule: 'not-a-catalog',
        message: `"${key}" is not a catalog. A catalog names the resource it seeds and lists its entries: ` +
          `\`${key}: { resource: <Resource>, entries: [...] }\`.`,
        path: at(doc, key),
      });
    }
  }
  const [config] = readConfigs([doc, ...docs.filter((d) => d !== doc && d.type === 'openapi')]);
  for (const [key, catalog] of Object.entries(config?.catalogs ?? {})) {
    const where = at(doc, key);
    if (!catalog.resource) {
      errors.push({
        rule: 'unknown-config-resource',
        message: `Catalog "${key}" seeds ${catalog.resourceName}, which no OpenAPI document in domain "${config.domain}" serves.`,
        path: where,
      });
      continue;
    }
    if (!schemaIndex.get(config.domain ?? null, catalog.resourceName)?.properties?.has('source')) {
      errors.push({
        rule: 'config-resource-without-source',
        message: `${catalog.resourceName} is seeded by catalog "${key}" but does not declare \`source\`. ` +
          'Add `source: { $ref: https://contracts.codeforamerica.org/core/defs/enums.yaml#/$defs/ConfigSource }`.',
        path: where,
      });
    }
  }
  return errors;
}

/**
 * `nullable`, which OpenAPI 3.1 removed.
 *
 * The documents declare OpenAPI 3.1, whose schemas are JSON Schema 2020-12:
 * a field that may be null says `type: [string, "null"]`. `nullable: true` is
 * the 3.0 spelling. A validator implementing 2020-12 either ignores it, so a
 * null is refused, or — beside `allOf` with no `type` — refuses the schema.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {object[]}
 */
function removedNullable(doc) {
  if (!['openapi', 'asyncapi', 'schema', 'components', 'compositions'].includes(doc.type)) return [];
  const errors = [];
  const walk = (node, at) => {
    if (Array.isArray(node)) { node.forEach((item, i) => walk(item, `${at}/${i}`)); return; }
    if (!node || typeof node !== 'object') return;
    if (node.nullable === true) {
      errors.push({
        rule: 'nullable-keyword',
        message: `${at || '/'} uses \`nullable\`, which OpenAPI 3.1 removed. Write \`type: [<type>, "null"]\`, ` +
          'or for a $ref, `anyOf: [{ $ref: ... }, { type: "null" }]`.',
        path: `${doc.path}#${at}`,
      });
    }
    for (const [key, value] of Object.entries(node)) {
      // A property named `nullable` is a field, not the keyword.
      if (key === 'properties' && value && typeof value === 'object') {
        for (const [name, schema] of Object.entries(value)) walk(schema, `${at}/properties/${name}`);
      } else {
        walk(value, `${at}/${key}`);
      }
    }
  };
  walk(doc.content, '');
  return errors;
}

/**
 * `x-environments` markers, which nothing reads any more: what differs by
 * environment is written in that environment's overlay, applied at release
 * (packages/blueprint-core/docs/concepts/build-and-release.md). A marked node is kept in every
 * environment, so each is reported.
 *
 * @param {object} doc
 * @returns {object[]} Warnings
 */
function removedEnvironmentMarkers(doc) {
  const warnings = [];
  const walk = (node, at) => {
    if (Array.isArray(node)) { node.forEach((item, i) => walk(item, `${at}/${i}`)); return; }
    if (!node || typeof node !== 'object') return;
    if ('x-environments' in node) {
      warnings.push({
        rule: 'x-environments-ignored',
        message: `${at || '/'} has \`x-environments\`, which is ignored: the node is kept in every environment. ` +
          'Write what differs in one environment in its overlay (blueprint-release --env-overlay), and remove the marker.',
        path: `${doc.path}#${at}`,
      });
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${at}/${key}`);
  };
  walk(doc.content, '');
  return warnings;
}

/**
 * The events a set documents: every AsyncAPI channel, and every event resolve
 * generates from the set's APIs and state machines, whether or not the set has
 * been resolved yet.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ channels: { bySpec: Map<string, Set<string>>, all: Set<string> }, generated: Map<string, string>, generatedDocs: Set<string>, declared: Map<string, Map<string, string>> }}
 *   `generated`: each generated event's type, to the path of the document it is generated into;
 *   `declared`: each event type written by hand, to the documents declaring it (path → relativePath)
 */
function eventIndex(docs) {
  const channels = buildChannelIndex(docs);
  const generated = new Map();
  let catalogs = [];
  try {
    catalogs = eventsAsyncapis(docs.filter((d) => d.relativePath !== null));
  } catch {
    // The set does not generate; that is reported where it fails.
  }
  const generatedDocs = new Set(catalogs.map((catalog) => catalog.relativePath));
  for (const catalog of catalogs) {
    for (const [type, channel] of Object.entries(catalog.content.channels)) {
      // A reference to the channel another document generates, for an event
      // this one receives; it's generated there.
      if (channel?.$ref) continue;
      generated.set(type, catalog.relativePath);
      channels.all.add(type);
    }
  }
  return { channels, generated, generatedDocs, declared: declaredByHand(docs, generatedDocs) };
}

/**
 * Each event type the hand-written AsyncAPI documents declare, to the
 * documents declaring it. A document with servers of its own is reached over a
 * connection, such as a WebSocket, and its channels are that API's addresses,
 * not event types. A channel that refers to another with $ref describes
 * nothing a second time.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {Set<string>} generatedDocs - The documents the build generates
 * @returns {Map<string, Map<string, string>>} event type → (path → relativePath)
 */
function declaredByHand(docs, generatedDocs) {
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
  return declared;
}

/**
 * Event types this document and another hand-written one both declare.
 *
 * An event type has one source. Most are generated, and a hand-written channel
 * for one of those is channel-generated. The few written by hand, for an event
 * no resource backs yet, can still be written twice, in two files or two
 * packages, which would leave what the event carries to load order.
 *
 * @param {import('../types.js').Doc} doc - An AsyncAPI document
 * @param {Map<string, Map<string, string>>} declared - From eventIndex
 * @returns {object[]}
 */
function duplicateChannels(doc, declared) {
  const errors = [];
  for (const [key, channel] of Object.entries(doc.content?.channels ?? {})) {
    const declaring = declared.get(channel?.address ?? key);
    if (!declaring || declaring.size < 2 || !declaring.has(doc.path)) continue;
    errors.push({
      rule: 'duplicate-channel',
      message: `${channel?.address ?? key} is declared by ${[...declaring.values()].join(' and ')}. An event type has one source: declare it in one, and refer to it from the other with $ref.`,
      path: at(doc, 'channels', key),
    });
  }
  return errors;
}

/**
 * Channels written by hand that the build generates.
 *
 * An event generated from the contracts has one source. A hand-written channel
 * for it would be a second description that can drift from what is sent.
 *
 * @param {import('../types.js').Doc} doc - An AsyncAPI document
 * @param {Map<string, string>} generated - From eventIndex
 * @param {Set<string>} [generatedDocs] - The documents the build generates, whose channels are none written by hand
 * @returns {object[]}
 */
function channelsGenerated(doc, generated, generatedDocs = new Set()) {
  const errors = [];
  if (generatedDocs.has(doc.relativePath)) return errors;
  for (const [type, channel] of Object.entries(doc.content?.channels ?? {})) {
    const into = generated?.get(type);
    // A reference to the generated channel describes nothing a second time.
    if (!into || into === doc.relativePath || channel?.$ref) continue;
    errors.push({
      rule: 'channel-generated',
      message: `Channel "${type}" is generated into ${into} from the contracts. Remove it here.`,
      path: at(doc, 'channels', type),
    });
  }
  return errors;
}

/**
 * Calls that send their body as `body:` beside the method, which `requestBody:
 * {payload: …}` replaced — the Arazzo shape a call by operationId takes. Still
 * read, so a warning rather than an error.
 *
 * @param {import('../types.js').Doc} doc - A state-machine document
 * @returns {object[]}
 */
function deprecatedCallBodies(doc) {
  const warnings = [];
  const walk = (node, at) => {
    if (Array.isArray(node)) { node.forEach((item, i) => walk(item, `${at}/${i}`)); return; }
    if (!node || typeof node !== 'object') return;
    if (node.call && typeof node.call === 'object' && !Array.isArray(node.call) && 'body' in node.call) {
      warnings.push({
        rule: 'deprecated-call-body',
        message: 'A call\'s `body:` is deprecated: write `requestBody: {payload: …}`, as a call by operationId and an Arazzo step do.',
        path: `${doc.path}#${at}/call/body`,
      });
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${at}/${key}`);
  };
  walk(doc.content, '');
  return warnings;
}

/**
 * Actions declaring `schema.response`, which said what an action answered
 * with but gave nothing to fill it: an action answered with the record
 * whatever it said. `response: {schema, payload}` says both. Still read, so
 * a warning rather than an error.
 *
 * @param {import('../types.js').Doc} doc - A state-machine document
 * @returns {object[]}
 */
function deprecatedResponseSchemas(doc) {
  const warnings = [];
  for (const machine of doc.content?.machines ?? []) {
    for (const action of machine.actions ?? []) {
      if (action?.schema?.response === undefined) continue;
      warnings.push({
        rule: 'deprecated-schema-response',
        message: `${machine.object ?? 'A machine'}'s ${action.id} declares schema.response, which is deprecated: write response: {schema, payload}, giving the value it answers with beside its schema.`,
        path: at(doc, 'machines', doc.content.machines.indexOf(machine), 'actions', machine.actions.indexOf(action), 'schema', 'response'),
      });
    }
  }
  return warnings;
}

/**
 * Calls by method and path into another domain's records.
 *
 * A call by path is the machine's own direct write: it skips the API's checks
 * and the route table, so routing never sees it. That's right for a machine
 * writing its own domain's records — when the domain is routed, its reactions
 * are too — and wrong for another domain's, which may be answered elsewhere.
 * Those go through the other domain's API, by operationId.
 *
 * @param {import('../types.js').Doc} doc - A state-machine document
 * @returns {object[]}
 */
function pathCallsAcrossDomains(doc) {
  const own = doc.domain ?? doc.content?.domain;
  if (!own) return [];
  const warnings = [];
  const walk = (node, at) => {
    if (Array.isArray(node)) { node.forEach((item, i) => walk(item, `${at}/${i}`)); return; }
    if (!node || typeof node !== 'object') return;
    const call = node.call;
    if (call && typeof call === 'object' && !Array.isArray(call) && !call.operationId) {
      const method = ['POST', 'PATCH', 'GET', 'DELETE'].find((m) => typeof call[m] === 'string');
      const domain = method ? call[method].replace(/^\//, '').split('/')[0] : null;
      if (domain && !domain.startsWith('$') && domain !== own) {
        warnings.push({
          rule: 'call-by-path-across-domains',
          message: `${method} ${call[method]} is a call by path into ${domain}, so it skips that API and routing. Call the operation by its operationId.`,
          path: `${doc.path}#${at}/call`,
        });
      }
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${at}/${key}`);
  };
  walk(doc.content, '');
  return warnings;
}

/**
 * A named schema in a document's `$defs` with no `title`. Code generators,
 * diagrams and documentation name a type by its title, and show one without
 * as `{ type: object }`. An entry that is only a `$ref` is named by the
 * schema it refers to, so it needs none.
 *
 * @param {import('../types.js').Doc} doc
 * @returns {{ rule: string, message: string, path: string }[]}
 */
function untitledDefs(doc) {
  const defs = doc.type === 'overlay' ? null : doc.content?.$defs;
  if (!defs || typeof defs !== 'object' || Array.isArray(defs)) return [];
  return Object.entries(defs)
    .filter(([, schema]) => schema && typeof schema === 'object' && !Array.isArray(schema) && schema.title === undefined)
    .filter(([, schema]) => !(typeof schema.$ref === 'string' && Object.keys(schema).length === 1))
    .map(([name]) => ({
      rule: 'schema-title-missing',
      message: `$defs ${name} has no title, so code generators and documentation can't name its type. Add title: ${name}.`,
      path: `${doc.path}#${pointer('$defs', name)}`,
    }));
}

function validateDoc(doc, context) {
  const errors = [];
  const warnings = [];

  errors.push(...unreadableModel(doc));
  errors.push(...missingDomain(doc));
  errors.push(...badApiName(doc));
  errors.push(...undefinedDomain(doc, context.definedDomains));
  errors.push(...brokenFragmentRefs(doc));
  errors.push(...brokenExternalRefs(doc, context.byRelativePath, context.byUrl, context.frameworkUrl));
  errors.push(...unresolvedRelationshipResources(doc, context.schemaIndex));
  errors.push(...undeclaredRelationships(doc));
  errors.push(...removedNullable(doc));
  warnings.push(...removedEnvironmentMarkers(doc));
  warnings.push(...untitledDefs(doc));
  errors.push(...jsonLogicExpressions(doc));
  const conformance = context.schemaConformance.get(doc.relativePath ?? doc.path);
  if (conformance) {
    errors.push(...conformance.errors);
    warnings.push(...conformance.warnings);
  }

  errors.push(...unsupportedExtension(doc, context));
  errors.push(...extensionErrors(doc, context.extensions));

  // `version:` was a number nobody updated; $schema's URL names what a
  // document follows.
  if (VERSIONED.has(doc.type) && doc.content?.version !== undefined) {
    errors.push({
      rule: 'version-removed',
      message: 'version is no longer read: $schema names the schema this document follows, by its URL. Remove version.',
      path: at(doc, 'version'),
    });
  }

  switch (doc.type) {
    case 'openapi': {
      errors.push(...validateDerivedFields(doc));
      // An id is how an operation is found within its document, so it's one
      // operation's only (OpenAPI: unique among all operations described).
      for (const operation of context.operations?.repeated ?? []) {
        if (operation.file !== doc.relativePath) continue;
        errors.push({
          rule: 'operation-id-repeated',
          message: `operationId "${operation.id}" is on more than one operation in this document; ${operation.method} ${operation.path} is one.`,
          path: doc.path,
        });
      }
      // A deprecated spec is kept for consumers still on it and is not held to
      // current pattern rules.
      if (isDeprecated(doc.content)) break;

      const domain = doc.content?.info?.['x-domain'];
      const sameDomainSchemas = context.domainSchemas.get(domain) ?? new Set();
      for (const finding of validateApiPatterns(doc.content, doc.path, sameDomainSchemas)) {
        (finding.severity === 'warning' ? warnings : errors).push(finding);
      }
      warnings.push(...sortDeclaredWithoutAllowlist(doc));
      errors.push(...inlineExampleErrors(doc, context.byRelativePath, context.docsByUrl));
      for (const at of xVisibilityIn(doc.content)) {
        warnings.push({
          rule: 'x-visibility-ignored',
          message: '`x-visibility` is ignored: nothing read it. Who may call an API or operation is its OpenAPI `security`. Remove it.',
          path: `${doc.path}#${at}`,
        });
      }
      if (doc.content?.['x-events'] !== undefined) {
        warnings.push({
          rule: 'x-events-ignored',
          message: '`x-events` is ignored: the events an API sends are generated into an AsyncAPI document beside it, ' +
            'from its resources and their state machines\' `emits:`. Remove it.',
          path: at(doc, 'x-events'),
        });
      }
      break;
    }

    case 'asyncapi':
      errors.push(...channelsGenerated(doc, context.generatedEvents, context.generatedDocs));
      errors.push(...duplicateChannels(doc, context.declaredEvents));
      errors.push(...channelNameErrors(doc, context.domains));
      break;

    case 'state-machine':
      // Nothing reads it, and a guard that isn't there is treated as satisfied,
      // so a document still naming a library is refused, not quietly unguarded.
      if (doc.content?.extends !== undefined) {
        errors.push({
          rule: 'extends-removed',
          message: `extends is no longer read: every state machine has the framework's procedures, such as requestTimer, without it. ` +
            'Declare guards and procedures in this document, and write a role check as actors on the guard (actors: [agent]).',
          path: at(doc, 'extends'),
        });
      }
      if (doc.content?.eventsSpec !== undefined) {
        warnings.push({
          rule: 'deprecated-events-spec',
          message: '`eventsSpec` is ignored: the events a machine sends are declared under its `emits:`, and ' +
            'the build documents them in the AsyncAPI document it generates beside the API. Remove it.',
          path: doc.path,
        });
      }
      if (doc.content?.apiSpec !== undefined) {
        warnings.push({
          rule: 'deprecated-api-spec',
          message: '`apiSpec` is ignored: each machine attaches to the resource in its domain named for its object, ' +
            'in whichever OpenAPI document declares it. Remove it.',
          path: doc.path,
        });
      }
      warnings.push(...deprecatedCallBodies(doc));
      warnings.push(...pathCallsAcrossDomains(doc));
      warnings.push(...deprecatedResponseSchemas(doc));
      // Needs no role vocabulary, so it's checked whether or not there is one.
      errors.push(...evaluateErrors(doc, context.annotations.graphs).map(inDoc(doc)));
      if (context.validRoles === null) {
        errors.push({
          rule: 'missing-role-vocabulary',
          message:
            'No $defs.RoleType.enum found in the document set, so actor roles cannot be ' +
            'checked. Build the contracts before validating state machines.',
          path: doc.path,
        });
        break;
      }
      errors.push(...validateWithinFile(doc.path, doc.content, { validRoles: context.validRoles, inherited: inheritedOf(context.docs.filter((d) => d.type === 'state-machine')) }).map(inDoc(doc)));
      errors.push(
        ...validateCrossArtifact(doc.path, doc.content, context.schemaIndex, context.collectionIndex, {}, context.operations, new Set(context.annotations.registryEntryIds.keys())).map(inDoc(doc))
      );
      errors.push(...validateEvents(doc, context.channels, context.domains).map(inDoc(doc)));
      errors.push(...resourcesNotNested(doc, context.docs));
      break;

    case 'rules':
      errors.push(...validateRulesDoc(doc.content).map(inDoc(doc)));
      break;

    case 'config':
      errors.push(...configCatalogs(doc, context.docs, context.schemaIndex));
      break;

    case 'arazzo':
      errors.push(...validateArazzo(doc, context.operations, context.docs));
      break;

    case 'sla-types':
      errors.push(...validateSlaTypeFields(doc, context.collectionProperties));
      break;

    case 'metrics':
      errors.push(...validateMetricFields(doc, context.collectionProperties));
      break;

    case 'annotations':
      errors.push(...validateAnnotations(doc, context.annotations).map(inDoc(doc)));
      break;

    case 'compositions': {
      // The composition validators take { domain, doc }; the domain names the
      // compositions in messages.
      const compositionDoc = {
        domain: doc.domain ?? stemOf(doc.relativePath ?? doc.path, 'compositions'),
        doc: doc.content,
      };
      errors.push(
        ...validateResourceNames(compositionDoc, context.resourceSchemaIndex).map(inDoc(doc)),
        ...validateEditableKeys(compositionDoc).map(inDoc(doc)),
        ...validateBindFields(compositionDoc, context.resourceSchemaIndex).map(inDoc(doc)),
        ...validateFieldsArrays(compositionDoc, context.resourceSchemaIndex).map(inDoc(doc)),
        ...validateSortableConfig(compositionDoc).map(inDoc(doc)),
        ...validateFlattenAndLinks(compositionDoc, context.resourceSchemaIndex, context.itemGetIndex).map(inDoc(doc)),
        ...validateCompositionFilters(doc)
      );
      break;
    }

    case 'unknown':
      errors.push({
        rule: 'unrecognized-contract-type',
        message:
          'File could not be typed — no $schema declaration and no recognized filename suffix. ' +
          'Add a $schema, rename it to a recognized suffix, or move it out of the contract tree.',
        path: doc.path,
      });
      break;

    default:
      if (VALIDATED_ELSEWHERE.has(doc.type)) {
        break; // covered by the tool named above
      } else if (!SCHEMA_VALIDATED_ONLY.has(doc.type)) {
        errors.push({
          rule: 'no-validator',
          message:
            `Contract type '${doc.type}' has no validator and is not registered as ` +
            'schema-validated-only. It is not being checked.',
          path: doc.path,
        });
      }
  }

  return { errors, warnings };
}

/**
 * Render results for a human.
 *
 * Never truncated — a summary that hides errors costs more time than the lines
 * it saves. Callers wanting a short form should count `results` instead.
 *
 * @param {object[]} results
 * @returns {string}
 */
/** Where in its document a finding is, for the report, which names the document once above its findings. */
function placeIn(finding) {
  const hash = finding.path.indexOf('#');
  return hash === -1 ? '' : ` (at ${finding.path.slice(hash + 1) || '/'})`;
}

function formatReport(results) {
  const lines = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const result of results) {
    totalErrors += result.errors.length;
    totalWarnings += result.warnings.length;

    if (result.ok && result.warnings.length === 0) continue;

    lines.push(`  ${result.ok ? '⚠' : '✗'} ${result.path}`);
    for (const error of result.errors) {
      lines.push(`      error   ${error.rule ?? 'error'}${placeIn(error)}: ${error.message}`);
    }
    for (const warning of result.warnings) {
      lines.push(`      warning ${warning.rule ?? 'warning'}${placeIn(warning)}: ${warning.message}`);
    }
  }

  const clean = results.length - results.filter((r) => !r.ok || r.warnings.length).length;
  lines.push('');
  lines.push(
    `  ${results.length} documents — ${clean} clean, ` +
    `${totalErrors} error(s), ${totalWarnings} warning(s)`
  );

  return lines.join('\n');
}
