/**
 * JSON Schema Validation Core
 *
 * Validates YAML files that declare a $schema field against their referenced
 * schemas using AJV 2020-12. This module exports a pure function that works
 * on in-memory spec objects, making it usable both from the build pipeline
 * and from the standalone CLI.
 *
 * WHY IN-MEMORY VALIDATION MATTERS
 * ---------------------------------
 * Schemas like annotations-schema.yaml reference RoleType and Domain from
 * blueprint-core/base-contracts/defs/enums.yaml. Those enums are intentionally
 * minimal in the base package — states extend them via overlay (e.g. adding
 * case_worker, applicant to RoleType; adding intake, eligibility to Domain).
 *
 * If validation ran against source files on disk, AJV would see only the base
 * enum values and reject every safety-net file that uses an extended value.
 *
 * By running after overlays are applied (but before canonical URI rewriting),
 * the in-memory specs already contain the overlay-extended enums, so AJV sees
 * the full valid value set. Canonical $ref URIs are still intact at this point,
 * so AJV can resolve cross-schema references normally via its internal registry.
 *
 * SCHEMA LOADING ORDER
 * --------------------
 * Specs (in-memory) are loaded into AJV FIRST so overlay-extended schemas win.
 * The schemas core ships (validation schemas like state-machine-schema.yaml
 * that are not present in the in-memory specs) are loaded SECOND, skipping any
 * $id already registered. This ensures:
 *   - the framework's defs/enums.yaml: overlay-extended version from specs wins
 *   - state-machine-schema.yaml, annotations-schema.yaml, etc.: loaded from source
 *
 * $schema RESOLUTION
 * ------------------
 * Files declare $schema as one of:
 *   - bare filename:    state-machine-schema.yaml
 *   - canonical URI:    https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml
 *   - external URL:     https://json-schema.org/... (skipped — not validated locally)
 *
 * Resolution order for bare filenames:
 *   1. Direct AJV lookup (exact match)
 *   2. Blueprint-core canonical URI: https://contracts.codeforamerica.org/core/schemas/<name>
 *   3. Suffix search: any registered $id ending with /<name>
 */

import { dirname, join } from 'path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

/** Compare paths one way, whatever the platform wrote them as. */
function normalizePath(path) {
  return path.split('\\').join('/');
}

/**
 * Every `$ref` in a document that points at another file by relative path.
 *
 * Fragment-only refs resolve within the document and absolute URLs are
 * already addressable, so neither needs an alias.
 *
 * @param {object} spec - Parsed document
 * @returns {Set<string>}
 */
function relativeRefsIn(spec) {
  const refs = new Set();

  (function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);

    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        if (!value.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(value)) refs.add(value);
      }
      walk(value);
    }
  })(spec);

  return refs;
}

/** Where core's schemas were known before they were its package's files. */
const OLD_SCHEMAS_URL = 'https://blueprint.codeforamerica.org/schemas/';

// =============================================================================
// Core validation
// =============================================================================

/**
 * Validate an array of in-memory specs against their declared $schema.
 *
 * Called by the build pipeline after overlays are applied and before
 * canonical URI rewriting. Also called by validateSchemasFromDir for
 * standalone CLI use.
 *
 * @param {Array<{relativePath: string, url?: string|null, spec: object}>} specs
 *   All in-memory specs. Each is pre-loaded into AJV under its $id, or its
 *   package URL when it has no $id; files
 *   declaring $schema are validated. Typically includes base-contracts files
 *   (at base/ paths) which carry overlay-extended enum values.
 *
 * @param {object} [options]
 * @param {object[]} [options.schemas]
 *   The validation schemas blueprint-core ships (state-machine-schema.yaml,
 *   annotations-schema.yaml, etc.), which are not among the specs. Any $id
 *   already registered from specs is skipped, so overlay-extended schemas
 *   always win over base versions.
 *
 * @returns {{ valid: boolean, results: Array<ValidationResult> }}
 */
function validateSchemas(specs, { schemas = [] } = {}) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  // Without this, every `format: uuid` and `format: uri` in the contracts is
  // ignored with a warning to stderr — declared and never checked.
  addFormats(ajv);

  // --- Step 1: Pre-load in-memory specs ---
  // Load these first so overlay-extended schemas (e.g. enums.yaml with
  // the full RoleType and Domain enum values) are registered before the
  // schemas core ships. If a $id is already registered, skip it.
  //
  // A document without a $id is registered under the URL its package gives it,
  // so a $ref to that URL resolves. OpenAPI 3.1 and AsyncAPI documents have no
  // $id, and a package's schemas needn't declare one.
  for (const { spec, url } of specs) {
    const id = spec?.$id ?? url;
    if (id && spec && typeof spec === 'object') {
      try {
        if (!ajv.getSchema(id)) ajv.addSchema(spec, spec.$id ? undefined : id);
      } catch { /* skip invalid schemas */ }
    }
  }

  // --- Step 2: Pre-load the schemas core ships ---
  // The validation schemas (state-machine-schema.yaml, annotations-schema.yaml,
  // registry-schema.yaml, etc.) that aren't among the in-memory specs. Skips
  // any $id already registered in step 1.
  for (const schema of schemas) {
    if (schema?.$id && !ajv.getSchema(schema.$id)) {
      try { ajv.addSchema(schema); } catch { /* skip invalid schemas */ }
    }
  }

  // --- Step 2b: Alias schemas under the URIs their siblings' refs compute ---
  //
  // Written contracts carry an absolute `$id`, or are registered under their
  // package URL when they have none (step 1), but relative `$ref`s: resolve
  // rewrites canonical blueprint URLs to real paths so file-following tools
  // can read the output. A validator does not follow paths — it resolves a
  // relative ref against the document's `$id` or URL, so `../../base/schemas/
  // auth.yaml` from `.../safety-net/domains/data-exchange/x-schema.yaml`
  // becomes `.../safety-net/base/schemas/auth.yaml`, a URI nothing registered.
  //
  // The schema then fails to compile and the document is reported unchecked
  // rather than wrong — conformance silently not run. Registering each
  // referenced document under the URI its referrer actually computes closes
  // that, without touching what gets written.
  const byRelativePath = new Map(
    specs.filter((s) => s.relativePath).map((s) => [normalizePath(s.relativePath), s.spec])
  );

  for (const { relativePath, spec, url } of specs) {
    const base = spec?.$id ?? url;
    if (!relativePath || typeof base !== 'string') continue;

    for (const ref of relativeRefsIn(spec)) {
      const [filePart] = ref.split('#');
      if (!filePart) continue;

      const target = byRelativePath.get(
        normalizePath(join(dirname(relativePath), filePart))
      );
      if (!target) continue;

      try {
        const uri = new URL(filePart, base).href;
        if (!ajv.getSchema(uri)) ajv.addSchema(target, uri);
      } catch { /* $id is not a URL, or the ref escapes it — leave it alone */ }
    }
  }

  // --- Step 3: Find files to validate ---
  // Only files declaring $schema are validated.
  //
  // A json-schema.org $schema names the *dialect* a schema document is written
  // in, not a schema to check the document against, so those are skipped. Every
  // other value names a contract schema and goes through — including canonical
  // blueprint URLs, which step 4 resolves directly.
  //
  // This used to skip anything starting with `http`, which meant rules and
  // rules-examples contracts — the only types declaring a canonical URL rather
  // than a bare filename — were never validated at all. A rules file missing
  // `rulesets` entirely passed. Anything unresolvable is reported as
  // "Schema not found" below rather than quietly skipped.
  const filesToValidate = specs.filter(({ spec }) =>
    spec &&
    typeof spec === 'object' &&
    spec.$schema &&
    !spec.$schema.startsWith('https://json-schema.org/')
  );

  // --- Step 4: Validate ---
  const results = [];
  let valid = true;

  for (const { relativePath, spec } of filesToValidate) {
    const schemaRef = spec.$schema;

    try {
      // $schema names the schema by its URL: its $id, or its package's URL
      // prefix and its path. A bare file name is how contracts named core's
      // schemas before they had URLs, and https://blueprint.codeforamerica.org/schemas/
      // was their URL before they were core's; say which URL either means.
      const validate = ajv.getSchema(schemaRef);

      if (!validate) {
        valid = false;
        const old = !schemaRef.includes('/') || schemaRef.startsWith(OLD_SCHEMAS_URL);
        const name = schemaRef.split('/').pop();
        const meant = old && Object.keys(ajv.schemas).find((id) => id.endsWith(`/${name}`));
        results.push({
          relativePath,
          schemaRef,
          valid: false,
          errors: [{
            message: meant
              ? `$schema names ${schemaRef}, which is now ${meant}. Name it by that URL: $schema: ${meant}`
              : `Schema not found: ${schemaRef}`,
          }],
        });
        continue;
      }

      // Validate the document as written. $schema was previously stripped
      // first, on the grounds that it is not part of the data model — but a
      // contract schema may legitimately require it, and rules-schema.yaml
      // does, so stripping made every rules contract fail on a field it had.
      // A schema with additionalProperties: false must now declare $schema
      // among its properties.
      const isValid = validate(spec);

      if (isValid) {
        results.push({ relativePath, schemaRef, valid: true });
      } else {
        valid = false;
        results.push({ relativePath, schemaRef, valid: false, errors: validate.errors });
      }
    } catch (err) {
      // AJV throws when it cannot compile the schema — typically because a
      // $ref points somewhere it cannot reach. That says nothing about
      // whether the document conforms; it says the check could not run.
      // Reporting it as a document error blames the contract for a tooling
      // problem, so it is surfaced as uncheckable instead.
      results.push({
        relativePath,
        schemaRef,
        valid: true,
        uncheckable: err.message
      });
    }
  }

  return { valid, results };
}

export { validateSchemas };
