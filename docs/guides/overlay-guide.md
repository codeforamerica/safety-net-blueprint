# Overlay Guide

> **Status: Draft**

Overlays are the mechanism for customizing base specs without forking them. They let you adapt the base contracts to your requirements — different enum values, additional properties, local terminology — while still tracking the shared baseline.

## How It Works

The build pipeline merges base specs with your overlay files into a build output directory. All tooling — mock server, Postman generation, client generation — operates on the build, never the base specs directly.

```bash
npm run build -- --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>
```

The safety-net overlays in this repo are at `packages/safety-net-contracts/src/overlays/`. See [Build and Release](../architecture/build-and-release.md) for the full pipeline stages.

## Overlay File Structure

Overlays use the [OpenAPI Overlay Specification 1.0.0](https://github.com/OAI/Overlay-Specification):

Overlay files can be organized however you like — one file per OpenAPI spec being modified is a common pattern, but not required. The overlay directory is scanned recursively; any `.yaml` file starting with `overlay: 1.0.0` is discovered and applied.

## Overlay Actions

### Replace Values

Replace enum values, descriptions, or other scalar values:

```yaml
- target: $.Person.properties.status.enum
  description: Use California terminology
  update:
    - active
    - inactive
    - pending_review
```

### Set Where an API Runs

Don't overlay `servers`. Where an API runs is an environment's value: the build gives every API in a context one server, named for it (`${INTAKE_URL}` for `intake`), and replaces any `servers` an overlay sets, with a warning. Give the address in each environment's env file:

```bash
# environments/production.env
INTAKE_URL=https://benefits.example.gov/intake
COMMUNICATION_URL=https://ai.example.gov/communication
```

See [Release](../architecture/build-and-release.md#7-release).

### Add Properties

Add new fields to an existing schema:

```yaml
- target: $.Person.properties
  description: Add state-specific fields
  update:
    stateId:
      type: string
      description: State-assigned identifier
    localOffice:
      type: string
      description: Local office code
```

### Remove Properties

Remove fields that don't apply to your state:

```yaml
- target: $.Person.properties.federalId
  description: Not used in this state
  remove: true
```

### Rename Properties

Rename a property to match state-specific terminology. This is a custom extension to the OpenAPI Overlay spec that copies the full property definition to a new name and removes the old one:

```yaml
- target: $.Person.properties.federalProgramId
  description: Use California-specific name
  rename: calworksId
```

The entire property definition (type, description, pattern, enum, etc.) is preserved under the new name. This is useful when:
- A state uses different terminology for the same concept
- You want to align API field names with state system field names
- The base schema uses a generic name that should be state-specific

### Append to an Array

Add items to an existing array without replacing the baseline items. This is a custom extension and is the main way to extend behavioral YAML arrays (transitions, rules, SLA types, metrics):

```yaml
- target: $.slaTypes
  description: Add TANF standard SLA type
  append:
    - id: tanf_standard
      name: TANF Standard
      duration:
        amount: 45
        unit: days
      warningThresholdPercent: 75
```

Use `append:` when you want to extend the baseline. Use `update:` when you want to replace the array entirely.

### Add a New Key

Create a new key at a path that must not already exist. Unlike `update:`, `add:` is a strict create — it warns and skips rather than overwriting if the key is present. The primary use case is composition overlays, where you want an accidental collision with a baseline key to produce a warning rather than a silent clobber.

**Add a new top-level composition:**
```yaml
- target: $.compositions.fosterCareHistory
  description: Add a California-specific foster care history composition
  add:
    resource: foster-care-records
    bind: applicationId
    endpoint:
      path: /applications/{applicationId}/foster-care-history
```

**Add a section to an existing sectionView:**
```yaml
- target: $.compositions.applicationReview.sections.foster-care
  description: Add foster care section for California's extended eligibility rules
  add:
    resource: foster-care-records
    bind: applicationId
    index:
      fields: [id, memberId, status, placementDate]
```

**Add an include node to an existing composition:**
```yaml
- target: $.compositions.applicationReview.panel.include.caseNotes
  description: Add case notes to every section panel
  add:
    resource: case-notes
    bind: applicationId
```

`add:` navigates the parent path strictly — it does not auto-create intermediate keys. If the parent does not exist, the action warns and skips. If the key already exists, it warns and skips. Use `update:` to merge into or create intermediate structure; use `add:` when the key must be new. For adding to arrays, use `append:` instead.

`add:` supports `$ref` for loading values from an external file, consistent with `replace:`:

```yaml
- target: $.compositions.fosterCareHistory
  description: Load composition definition from a separate file
  add:
    $ref: ./compositions/foster-care-history.yaml
```

## Composition Overlays

States can extend a domain's composition config by dropping an overlay file at `overlays/{state}/{domain}-compositions.yaml`. The build pipeline discovers these files automatically alongside the base composition config. See [Resource Composition](../architecture/cross-cutting/resource-composition.md#overlay-extensibility) for the full pattern.

The overlay file uses the standard `overlay: 1.0.0` header so the resolver treats it as an overlay rather than a base composition file. Use `add:` for new keys so an accidental collision with a baseline key produces a warning rather than a silent overwrite.

## Behavioral YAML Targets

The same overlay mechanism works for behavioral YAML files — state machines, rules, SLA types, and metrics — not just OpenAPI specs. A single overlay file can target both:

```yaml
actions:
  - target: $.Person.properties.status.enum   # targets an OpenAPI spec file
    description: Use state-specific status values
    update: [active, inactive, pending_review]

  - target: $.slaTypes[?(@.id == 'snap_expedited')].duration.amount  # targets a behavioral YAML file
    description: Extend SNAP expedited deadline per state waiver
    update: 10
```

The resolver automatically routes each action to the correct file based on which file contains the target path. No `file:` property needed unless the same path exists in multiple files.

### Filter Expressions

To target a specific item in a behavioral YAML array, use a filter expression:

```
$.arrayName[?(@.field == 'value')].propertyToModify
```

**Modify a specific SLA type:**

```yaml
- target: $.slaTypes[?(@.id == 'snap_expedited')].duration.amount
  description: Extend SNAP expedited to 10 days per state waiver
  update: 10
```

**Remove a specific metric:**

```yaml
- target: $.metrics[?(@.id == 'release_rate')]
  description: Remove release_rate metric (not tracked in this state)
  remove: true
```

Filter expressions support string, numeric, and boolean values:
- `[?(@.id == 'snap_expedited')]` — string match
- `[?(@.order == 1)]` — numeric match
- `[?(@.enabled == true)]` — boolean match

### Quoted names and indexes

A key with a dot or brackets in it, such as a grouped fact or a per-item fact in a rules file, is written as a quoted name:

```yaml
- target: $.rulesets.interviewFlags.outputs['risks.earnedIncomeVaries']
  remove: true
- target: $.rulesets.review.outputs['reviewMonths[].qualifies']
  remove: true
```

An item can also be picked by its position, counting from the end when negative: `$.machines[0]`, `$.steps[-1]`. Prefer a filter when an item has an id, since a position changes when the list does.

Targets are a subset of JSONPath: dotted names, quoted names, indexes and `==` filters. Anything else, such as a wildcard (`[*]`), a slice (`[0:2]`) or a descendant selector (`..`), is an error naming the target, so an overlay never silently matches nothing.

### State machine targets

State machine files use a top-level `machines:` array. Use a filter expression to target a specific machine by its `object` name, then drill into its `actions`, `emits`, or `on`. Guards and procedures are top-level lists shared by every machine in the file:

**Add a guard to a specific transition:**

```yaml
- target: $.machines[?(@.object == 'Task')].actions[?(@.id == 'claim')].guards
  description: Require office match before claiming
  update:
    - actors: [case_worker]
      conditions:
        - callerOfficeMatchesTask
```

**Add a new action:**

```yaml
- target: $.machines[?(@.object == 'Task')].actions
  description: Add supervisor-override action for state-specific escalation path
  append:
    - id: supervisor-override
      description: POST /tasks/{taskId}/supervisor-override — Supervisor bypasses standard escalation
      guards:
        - actors: [supervisor]
      transition: {from: [in_progress, pending], to: escalated}
      steps:
        - set: {field: escalatedAt, value: $now}
        - emit: escalated
```

An `emit:` step names one of the machine's `emits:` by its short id; the build expands it to `workflow.task.escalated`.

**Replace a procedure's steps:**

```yaml
- target: $.procedures[?(@.id == 'assignToQueue')]
  description: Replace queue assignment with county-based routing
  update:
    id: assignToQueue
    steps:
      - set: {field: queueId, value: $countyQueue.id}
```

**Add a new event subscription:**

```yaml
- target: $.machines[?(@.object == 'Task')].on
  description: React to county transfer events
  append:
    - type: case-management.case.county_transferred
      steps:
        - call: assignToQueue
```

## Global Config Options

The `config` root key in any overlay file sets cross-cutting defaults that apply across the entire built spec. It is processed by the build pipeline before any `actions` are applied.

```yaml
# Example: global-config.yaml in your overlay directory
overlay: 1.0.0
info:
  title: My State Overlay
  version: 1.0.0

config:
  x-casing:
    style: snake_case
  x-pagination:
    style: cursor
  x-search:
    style: filtered
  x-relationship:
    style: expand
```

| Key | Options | Default | Description |
|-----|---------|---------|-------------|
| `x-casing` | `camelCase`, `snake_case` | `camelCase` | How adapters and mock servers serialize field names on the wire. This is a rendering hint — YAML property names in specs, overlays, and annotations are always camelCase regardless of this setting. |
| `x-pagination.style` | `offset`, `cursor`, `page`, `links` | `offset` | Pagination strategy for list endpoints |
| `x-search.style` | `simple`, `filtered`, `post-search` | `simple` | Search query pattern |
| `x-relationship.style` | `links-only`, `expand`, `include`, `embed` | none (metadata only) | Global default style for FK references. Applies to response schemas only — request body schemas (POST/PUT/PATCH) always keep plain scalar FKs regardless of this setting. Per-field `style` annotations override this default and are honored wherever they appear. When omitted, fields with no per-field `style` are left as-is. |

Only include keys you want to override — omitted keys use their defaults. Each key may only appear once across all overlay files; duplicates produce an error. We recommend keeping config in a dedicated file (e.g., `global-config.yaml`) separate from schema modifications.

## Relationship Configuration

FK fields in the base specs are plain string IDs. States can declare how related resources are represented by adding `x-relationship` to FK fields via overlays. The resolver transforms the spec at build time based on the chosen style.

### Available styles

| Style | Description | Status |
|-------|-------------|--------|
| `links-only` | Adds a `links` object with URIs to related resources | Default, implemented |
| `expand` | Replaces FK field with the related object, resolved at build time | Implemented |
| `include` | JSON:API-style sideloading in an `included` array | Planned |
| `embed` | Always inline related resources in the response | Planned |

### Setting a global default

Set `x-relationship.style` in the `config` block — see [Global Config Options](#global-config-options).

### Per-field configuration

Add `x-relationship` to specific FK fields via overlay actions. Per-field `style` overrides the global default:

```yaml
actions:
  - target: $.components.schemas.Task.properties.assignedToId
    file: workflow-openapi.yaml
    description: Expand assignedToId with field subset
    update:
      type: string
      format: uuid
      description: Reference to the User assigned to this task.
      x-relationship:
        resource: User
        style: expand
        fields: [id, name, email]
```

- `resource` (required) — the target schema name (e.g., `User`, `Case`)
- `style` (optional) — overrides the global style for this field
- `fields` (optional, expand only) — subset of fields to include; supports dot notation for nested relationships

### What each style produces

**links-only** keeps the FK field and adds a read-only `links` object to the parent schema:

```yaml
# Base: Task.assignedToId → User
# Result:
Task:
  properties:
    assignedToId:
      type: string
      format: uuid
    links:
      type: object
      readOnly: true
      properties:
        assignedTo:
          type: string
          format: uri
```

**expand** adds the related object beside the FK field, resolved at build time. The new field is named for the FK without its `Id` suffix, the FK stays, and the response shape is static — no query parameters needed.

Without `fields` — the field is a `$ref` to the related schema where it's declared, and example data is recursively expanded. A schema in another document, such as another domain's, is referred to by the relative path to that document, not copied into this one. If the related schema has its own `x-relationship` annotations, those FK fields are also expanded (in both schema and example data). Unannotated FK fields on the related schema remain as plain IDs.

```yaml
# x-relationship: { resource: User, style: expand }
# Schema result:
Task:
  properties:
    assignedToId:
      type: string
      format: uuid
    assignedTo:
      $ref: '#/components/schemas/User'

# With User in identity's document instead, x-relationship: { resource: User, domain: identity, style: expand }:
#   assignedTo:
#     $ref: '../identity/identity-openapi.yaml#/components/schemas/User'

# Example data result (assuming User.teamId has x-relationship: { resource: Team, style: expand }):
# TaskExample1.assignedTo:
#   id: user-001
#   name: Jane Smith
#   team:           ← expanded because User.teamId also has x-relationship
#     id: team-001
#     name: Intake Team
#   departmentId: dept-001   ← kept as plain ID — no x-relationship annotation
```

With `fields` — an inline subset object is produced:

```yaml
# x-relationship: { resource: User, style: expand, fields: [id, name, email] }
# Result:
Task:
  properties:
    assignedTo:
      type: object
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        email: { type: string, format: email }
```

### Dot notation in fields

Use dot notation in `fields` to reach into related resources across FK chains. Each segment must correspond to an FK field annotated with `x-relationship` on the intermediate schema.

```yaml
# Task.caseId → Case, Case.applicationId → Application
x-relationship:
  resource: Case
  style: expand
  fields:
    - id              # Case.id
    - status          # Case.status
    - application.id  # Case → Application → id
    - application.name
```

Result:

```yaml
Task:
  properties:
    case:
      type: object
      properties:
        id: { type: string, format: uuid }
        status: { type: string }
        application:
          type: object
          properties:
            id: { type: string, format: uuid }
            name: { type: string }
```

Dot notation works to any depth. Example data is also transformed — FK UUIDs are joined across example files to produce the nested structure.

You can choose how much of a chain to traverse per field:

```yaml
fields:
  - id
  - applicationId          # raw UUID — keep the FK as-is
  - application.id         # expand one level: Case → Application
  - application.program.name  # expand two levels: Case → Application → Program
```

### Direction-aware expand

`expand` is for **forward** navigation — a resource pulling in a resource it depends on. The resolver detects direction from the spec's URL hierarchy: a sub-resource (e.g. `ApplicationMember` served at `/applications/{id}/members`) has a back-reference to its parent (`Application`), while siblings under a shared parent and resources at the top level are forward references to each other.

The resolver applies a global `expand` default only to forward references. The same global default on a back-reference would inline the parent into every child (and, transitively, into every place the child appears) — never the design intent.

| Configuration | Behavior |
|---|---|
| Global `expand` + forward FK | Expanded |
| Global `expand` + back-reference FK | Silently downgraded to `links-only` (scalar FK preserved) |
| Per-field `style: expand` + forward FK | Expanded |
| Per-field `style: expand` + back-reference FK | Requires `fields`. Errors at build time if `fields` is absent or empty. With `fields` present, the expand is honored silently (subset, bounded by dot-notation depth). |
| Per-field `style: links-only` on either direction | Honored (overrides global) |
| Cross-domain FK (`domain:` set on the annotation) | Always treated as forward — URL-hierarchy direction detection only makes sense within a single domain |

**`fields` must be a non-empty array when specified.** An empty `fields: []` is a configuration error and the resolver fails the build — it would otherwise produce `type: object, properties: {}` in the schema and `{}` in example data, which is never useful.

**Mutual forward references.** Two schemas at the same hierarchy level (neither is a parent of the other) can both `expand` each other. Both FKs are expanded. When example data forms a cycle (e.g. `case-001.householdId = household-001` and `household-001.primaryCaseId = case-001`), the resolver detects the repeated record id during expansion and includes only `{ id }` for the repeated record rather than expanding it further. A warning is emitted naming the cycle. At the schema level, full-schema mutual expand also produces circular `$ref`s in the built spec — valid OpenAPI, but most code generators and documentation tools cannot handle it. The resolver emits a warning when it detects such a cycle; break it by giving at least one edge a `fields` subset (which produces an inline object rather than a `$ref`).

## Target Path Syntax

Targets use JSONPath-like syntax. Where a schema lives determines its path prefix:

- **Schemas in API spec files** (e.g., `workflow-openapi.yaml`) — nested under `components/schemas`, so the target starts with `$.components.schemas.`
- **Schemas in shared component files** (e.g., `components/common.yaml`) — top-level in the file, so the target starts with `$.`

### The Whole Document

`$` targets the whole document, as the OpenAPI Overlay specification defines it. An `update` on it merges its keys in, which is how an overlay adds a new top-level key, such as a second sign-in scheme:

```yaml
- target: "$"
  files: https://blueprint.codeforamerica.org/base/components/security-schemes.yaml
  description: Callers sign in with OpenID Connect
  update:
    bearerAuth:
      type: openIdConnect
      openIdConnectUrl: https://login.example.gov/.well-known/openid-configuration
```

### Environment Overlays

There are two kinds of overlay, in the same format, applied at different times:

- **The set's overlays** apply to every environment: a state's changes, how its callers sign in, its sample data. Keep them in the set's `overlays/` folder and pass them with `blueprint-build --overlay`. They're applied at build.
- **An environment's overlay** changes how callers sign in, where that environment differs: the framework's `components/security-schemes.yaml`, and nothing else. Keep it in `environments/`, named for the environment (`environments/production.yaml`), and pass it with `blueprint-release --env-overlay`. It's applied at release, as Kustomize applies an environment's overlay to a base. An environment that signs in as the build does has none. One that changes any other document is refused: what the build generated from it wouldn't follow.

Write a value that differs by environment, such as a policy threshold, as a `${NAME}` placeholder, in a contract, a set's overlay or an environment's overlay. An API's address needs none: the build gives every API one, named for its context (`${INTAKE_URL}`), and replaces any `servers` an overlay sets ([Release](../architecture/build-and-release.md#7-release)). Give each environment's values in an env file beside its overlay (`environments/production.env`), passed with `blueprint-release --env-variables`. Release fills in every placeholder, in every document, generated ones included; one that is a whole value takes its value's type, such as a number. Everything released is published, so never write a secret in a contract, an overlay or an env file: an adapter holds the credentials for the service it calls, in its own deployment.

```yaml
# overlays/eligibility.yaml, a set's overlay
actions:
  - target: "$.rulesets.snapEligibility.constants.incomeLimit"
    files: domains/eligibility/eligibility-rules.yaml
    update: ${SNAP_INCOME_LIMIT}
```

```yaml
# environments/production.yaml
actions:
  - target: "$.bearerAuth"
    files: https://blueprint.codeforamerica.org/base/components/security-schemes.yaml
    update:
      openIdConnectUrl: ${SIGN_IN_URL}
```

```bash
# environments/production.env
INTAKE_URL=https://benefits.example.gov/intake
SNAP_INCOME_LIMIT=2510
SIGN_IN_URL=https://login.example.gov/.well-known/openid-configuration
```

See [Release](../architecture/build-and-release.md#7-release) and [API security declarations](../architecture/cross-cutting/identity-access.md#api-security-declarations).

### File Disambiguation

When the same schema name appears in multiple files, use `file:` to specify which one. Without it, an ambiguous match stops the build. `files:` is the same field and also takes a list.

Name one of the set's own files by its path in the set, such as `components/common.yaml`. Name a file from the framework or a contract package by its URL, such as `https://blueprint.codeforamerica.org/base/components/security-schemes.yaml`: it matches the document with that URL or `$id`, wherever the build puts the file.

```yaml
- target: $.Program.enum
  file: components/common.yaml
  description: Replace program names with state terminology
  update:
    - snap
    - tanf
    - medicaid
```

### Version and API Disambiguation

When multiple API versions exist (e.g., `applications.yaml` and `applications-v2.yaml`), use `target-version` or `target-api` to narrow the match:

```yaml
- target: $.components.schemas.Person.properties
  target-version: 2
  description: Add field only to v2 spec

- target: $.components.schemas.TranscriptionSession
  target-api: transcription-sessions
  description: Target the documents of an API declared within a domain
```

`target-api` matches a document's `info.x-api`, the API it declares within its domain ([x-extensions](../architecture/x-extensions.md#x-api)). `target-version` matches the filename version suffix (no suffix = 1, `-v2` = 2).

An action that matches no document, or several without `files`, `target-api` or `target-version` saying which, stops the build, listing every such action. It doesn't apply to nothing with a warning: an action that stops applying, because a package added a document with the same path, has to be noticed.

## Creating a New Overlay

Copy the example overlay as a starting point, then add actions for each modification needed:

```bash
cp packages/safety-net-contracts/src/overlays/config.yaml <your-overlay-dir>/config.yaml
```

## Working with Shared Types

Shared types (Address, Name, etc.) live in `components/*.yaml` and are referenced by multiple API specs via `$ref`. There are two approaches to customizing them:

### Approach 1: Modify the shared type via overlay

Changes propagate to all specs that reference the type.

```yaml
# Add a field to Address — affects all APIs
- target: $.Address.properties
  file: components/contact.yaml
  description: Add apartment/unit field to Address
  update:
    unit:
      type: string
      description: Apartment or unit number.
```

### Approach 2: Replace a $ref with an inline schema

Decouple from the shared type entirely. Use `update` to swap a `$ref` with a custom inline schema.

```yaml
- target: $.components.schemas.Person.allOf.0.properties.address
  file: persons.yaml
  description: Use custom address format
  update:
    type: object
    properties:
      street1:
        type: string
      street2:
        type: string
      city:
        type: string
      state:
        type: string
        enum: [CA]
      zipCode:
        type: string
        pattern: "^[0-9]{5}(-[0-9]{4})?$"
```

Note: the `components/` folder is preserved in build output — this is expected and harmless. Downstream tools consume the built API spec files, not the component files directly.

## Best Practices

### Use Descriptive Actions

Always include a `description` for each action:

```yaml
- target: $.Person.properties.sex.enum
  description: California Gender Recognition Act compliance  # Good
  update: [...]
```

### Keep Overlays Focused

Each action should do one thing. Don't combine unrelated changes:

```yaml
# Good: separate actions
- target: $.Person.properties.status.enum
  description: Update status values
  update: [...]

- target: $.Person.properties
  description: Add county field
  update:
    countyCode: {...}

# Avoid: combining unrelated changes in one action
```

### Cross-Artifact Impact of Field Renames

Overlays that rename a field or change enum values may break references across many artifact types. These failures are silent at overlay time — they only surface at runtime when a guard evaluates against an undefined field, or an annotation no longer maps to its schema path.

For `status` fields and other enums whose valid values come from a state machine, use [`x-enum-source`](../architecture/x-extensions.md#x-enum-source) instead of hardcoding an `enum:` list. The build pipeline injects state IDs automatically, so state renames propagate to the OpenAPI spec without a manual overlay.

When renaming a field, check for references in:
- `*-state-machine.yaml` — CEL `if:` and `condition:` expressions, `set: {field:}` steps, context binding `from:` paths
- `*-compositions.yaml` — `bind:` field names and `fields:` display arrays
- `*-annotations.yaml` — dot-notation field paths (e.g. `application.programsAppliedFor[]`)
- `*-sla-types.yaml` — field names in CEL conditions (`pauseWhen` and the rest), read as `object.<field>`
- `*-metrics.yaml` — field names in CEL `filter` expressions, read as `item.<field>`

Cross-artifact validation runs automatically after overlays are applied as part of the build pipeline and catches these mismatches before deployment. See [Cross-Artifact Field Reference Validation](../guides/validation.md#cross-artifact-field-reference-validation) for the full rule set.

### Test After Changes

Always validate after modifying overlays:

```bash
npm run build -- --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>
```

### Document State Differences

Add comments in the overlay explaining why changes are needed:

```yaml
actions:
  # California uses branded program names per state law AB-1234
  - target: $.components.schemas.Application.properties.programs.items.enum
    description: California branded program names
    update:
      - calfresh      # California's SNAP program
      - calworks      # California's TANF program
      - medi_cal      # California's Medicaid program
```

## Troubleshooting

### Target Not Found Warning

```
⚠ Target $.Person.properties.foo does not exist in base schema
```

**Cause:** The target path doesn't exist in the base schema.

**Fix:** Check the base schema structure and correct the path.

### Overlay Not Applied

If your changes don't appear in built specs:

1. Re-run resolution: `npm run build -- --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>`
2. Check the target path matches the file structure

### Validation Errors After Overlay

If validation fails after applying an overlay:

1. Check your overlay syntax is valid YAML
2. Ensure enum values are valid strings
3. Verify new properties have required fields (type, description)

## Reference

- [Overlay Guide](overlay-guide.md)
- [OpenAPI Overlay Specification](https://github.com/OAI/Overlay-Specification)
