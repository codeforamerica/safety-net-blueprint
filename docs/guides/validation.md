# Validation Guide

## Quick Start

```bash
npm run build               # Build base specs to packages/generated/build/
npm run release:local       # Release the build to packages/generated/released/dev-localhost/
npm run validate              # Validate the release (all layers)
npm run validate:lint         # Redocly lint only
npm run validate:patterns     # API design patterns only
```

For a description of all validation layers and the tools used, see [Contracts Build and Validation Pipeline](../architecture/contracts-pipeline.md).

## How Validation Works

Validation runs against the **released** output in `packages/generated/released/dev-localhost/`, not the raw source specs. Source specs name the framework's files by URL (e.g. `https://blueprint.codeforamerica.org/core/components/parameters.yaml#/LimitParam`), and the build is what brings those files into the set and turns the URLs into relative paths. Always run `npm run build` and `npm run release:local` before validating.

`npm run validate` runs four layers in sequence:

1. **OpenAPI** — every OpenAPI document conforms to the OpenAPI Initiative's JSON Schema for OpenAPI 3.1 (`schema-conformance`; the schema is vendored in core, `src/vendor/`), its `$ref` references resolve, and its examples match their schemas
2. **References** — every reference names something that is actually there:
   - fragment refs resolve within their own document (no dangling `#/components/...` pointers)
   - external `$ref`s name a document in the contract set — a path missing a
     directory segment is an error, not a silently inert reference. Canonical
     `https://blueprint.codeforamerica.org/...` refs are exempt; they resolve
     through the schema registry rather than by path
   - `x-relationship.resource` names a schema in the set. A value that resolves
     to nothing leaves the relationship inert — no transform is applied and the
     field stays a bare scalar — so this is an error rather than the build-time
     warning it used to be
   - a writable field named `…Id` that holds a uuid declares `x-relationship`.
     Without it, nothing can follow the link or check the record it names
     exists. Ids that point outside the set are plain strings, such as a
     Medicare number, and fields that are `readOnly` or `x-derived` are set by
     the server, so neither is checked. A uuid that names something outside the
     set declares `resource: External`
3. **Annotations** — dot-notation field paths in annotation files resolve to real schema properties
4. **State machines** — within-file consistency and cross-artifact checks (see below)

Every finding says where it is: its document's path, then `#` and a JSON Pointer into the document. The report names each document once, and shows the pointer after each finding's rule:

```
  ✗ …/workflow-metrics.yaml
      error   unknown-metric-dimension (at /metrics/0/dimensions/1): Metric m lists dimension "region", …
```

## State-Specific Validation

When working with state overlays, build with the overlay first, release the build, and validate the release:

```bash
npm run build -- --overlay=path/to/state/overlay
npm run release:local
npm run validate
```

## Validation Layers

### Lint (`validate:lint`)

HTTP method rules:
- POST must return 201
- DELETE must return 204
- GET single resource must handle 404

Naming conventions:
- Paths: kebab-case (`/user-profiles`)
- Operation IDs: camelCase (`listPersons`)
- Schemas: PascalCase (`PersonCreate`)

### Pattern Validation (`validate:patterns`)

List endpoints must have:
- `SearchQueryParam` or `q` parameter
- `LimitParam` or `limit` parameter
- `OffsetParam` or `offset` parameter
- Response with `items`, `total`, `limit`, `offset`

POST/PATCH must have a request body.

---

## Common Errors

### Additional Properties

```
Error: homeAddress must NOT have additional property 'country'
```

**Fix:** Remove the property from the example, or add it to the schema.

### Missing Required Properties

```
Error: must have required property 'signature'
```

**Fix:** Add the missing field to your example.

### Type Mismatch

```
Error: price must be number
```

**Fix:** Use the correct type (`99.99` not `"99.99"`).

---

## Customizing Rules

### Lint (`.redocly.yaml`)

```yaml
rules:
  info-contact: off              # Disable rule
  rule/post-must-return-201: warn  # Change severity
```

### Pattern Validation

Edit `packages/blueprint-cli/scripts/validate/openapi.js` to modify custom rules.

---

## Automatic Validation

The contracts are validated when they're built (`blueprint-build`) and again when the build is released (`blueprint-release`), which writes nothing if there's an error. The mock runs only a release, so it doesn't validate the contracts again; when it starts, it checks its seed data against their schemas. Skip that check with `SKIP_VALIDATION=true`.

---

## Schemas, Types and Extensions

Every contract that names a schema is checked against it, and the build checks how it names it:

- `$schema` names the schema by its URL, such as `https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml`; a file name alone, or the URL a framework schema had before it was the framework's own file, is an error giving the URL to use
- No `version:`: `$schema` names what the document follows (`version-removed`)
- A contract naming a package's own schema is type `custom`, checked against that schema, and belongs to a domain the set defines; a package schema may extend only the framework's registry or config schema (`extends-unsupported`). See [Contract Types](contract-types.md)
- Every `x-` extension a contract has matches its definition in the framework's [`defs/extensions.yaml`](../../packages/blueprint-core/base-contracts/defs/extensions.yaml) (`extension-shape`); `x-visibility`, no longer read, is warned about (`x-visibility-ignored`)
- No two files have one URL, such as two schemas declaring the same `$id` (`duplicate-url`)
- An OpenAPI document or a state machine whose content can't be read as one is an error on that file, and validation goes on to report everything else (`unreadable-model`)
- Every installed package's validators run, and each finding shows the package's name before its rule, such as `@codeforamerica/blueprint-harness-intake/duplicate-item-id`. A validator whose command can't be run, exits with an error or writes something that isn't a list of findings, or that reports on a contract that isn't of its own package's types, is an error on its package's `blueprint.yaml` (`validator-failed`, `validator-out-of-scope` and the like). See [Contract Types](contract-types.md#checks-across-contracts)
- A package's `package.json` `files` publishes its `blueprint.yaml`, its sources and the files its validators run, reading `files` as npm does, patterns and `!` included (`unpublished-file`). See [Contract Packages](contract-packages.md#writing-a-package)

---

## Cross-Artifact Field Reference Validation

Several artifact types reference OpenAPI schema field names by string — renames that aren't reflected across all artifacts fail silently at runtime. These validators catch mismatches after overlays are applied. See [Cross-Artifact Impact of Field Renames](overlay-guide.md#cross-artifact-impact-of-field-renames) for a checklist.

### State Machine Validation

State machine validation runs as part of `npm run validate`. It performs:

**Within-file consistency:**
- Transition `from`/`to` states are declared in the machine's `states` list
- Guard condition IDs reference declared guards (in the file, or the framework's)
- No `extends:`: every state machine has the framework's procedures, and a role check is `actors:` on a guard (`extends-removed`)
- String-form `call:` IDs reference declared procedures or actions
- No duplicate state, action, procedure, or guard IDs
- `$params.field` references in procedures match declared `parameters:`
- Actor role values are valid `RoleType` enum values

**Cross-artifact checks** (run after `npm run build`):
- Machine `object:` names exist in the built spec
- Context `from:` paths resolve to known API endpoints
- `$variable.field` references in all string values exist on the bound schema
- String literals in CEL enum comparisons are valid values for the field
- `set: {field:}` steps target fields that exist on the machine object schema
- `call: {METHOD: path}` paths exist in the built spec

### Composition Validation

```bash
npm run validate:compositions
```

- `bind:` field names exist on the referenced resource schema
- `fields:` array entries exist on the referenced resource schema

### Annotation Validation

Runs as part of `npm run validate`. Each `schema:` key (e.g. `application.programsAppliedFor[]`) resolves to a field that exists on the referenced resource schema.

### SLA and Metrics Validation

```bash
npm run validate:sla-metrics
```

- SLA type conditions (`autoAssignWhen`, `pauseWhen` and the rest) and metric `filter` expressions are CEL that parses, read the record through its variable (`object` in an SLA condition, `item` in a filter), and read only fields that exist on the target resource schema
- A JSON Logic expression in a metric filter, an SLA condition, or a `where:` is refused, with the CEL to write instead

---

## CI/CD

See [CI/CD for Backend](../guides/ci-cd-backend.md) for complete CI/CD examples.
