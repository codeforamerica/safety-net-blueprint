---
description: "Change the base contracts with overlays, without forking them."
---

# Overlay Guide

Overlays are the mechanism for customizing base specs without forking them. They let you adapt the base contracts to your requirements — different enum values, additional properties, local terminology — while still tracking the shared baseline.

## How It Works

The build applies your overlays to the base specs and writes the result to a build folder, which all tooling uses; see [Build and Release](../concepts/build-and-release.md#1-apply-overlays) for when overlays apply, a contract package's own included.

```bash
npx blueprint-build --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>
```

## Overlay File Structure

Overlays use the [OpenAPI Overlay Specification 1.0.0](https://github.com/OAI/Overlay-Specification). An overlay changes documents; settings for the whole set, such as how relationships are written, are in the set's `blueprint.yaml` ([Settings](contract-sets.md#settings)).

Overlay files can be organized however you like. The overlay directory is scanned recursively; any `.yaml` file starting with `overlay: 1.0.0` is discovered and applied. An overlay changes one file, named with `extends`, or one context, named with `x-domain` ([Naming what an overlay changes](#naming-what-an-overlay-changes)), so an overlay that changes several is several overlays.

## Overlay Actions

- **Standard actions**, from the Overlay Specification: `update` and `remove`.
- **Extensions of ours**, not in the Overlay Specification: `replace`, `add` and `rename`, and `append`, which is deprecated: `update` does what it does.

`update` merges as the Overlay Specification says: an object merges into the object already there, property by property, and a list is added to the end of the list already there. Anything else is replaced. To swap a whole list or object, use `replace`.

### Update Values

Change a description or another single value with `update`, or add values to an enum:

```yaml
- target: $.Person.properties.status.enum
  description: Add the status California uses
  update:
    - pending_review
```

To use other values in place of the enum's, use `replace` ([Replace a Value](#replace-a-value)).

### Set Where an API Runs

Don't overlay `servers`. Where an API runs is an environment's value: the build gives every API in a context one server, named for it (`${INTAKE_URL}` for `intake`), and replaces any `servers` an overlay sets, with a warning. Give the address in each environment's env file:

```bash
# environments/production.env
INTAKE_URL=https://benefits.example.gov/intake
TRANSCRIPTION_URL=https://ai.example.gov/transcription
```

See [Release](../concepts/build-and-release.md#7-release).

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

### Add to an Array

Add items to an existing array with `update`, which keeps the baseline's items. It's the main way to extend behavioral YAML arrays (transitions, rules, SLA types, metrics):

```yaml
- target: $.slaTypes
  description: Add TANF standard SLA type
  update:
    - id: tanf_standard
      name: TANF Standard
      duration:
        amount: 45
        unit: days
      warningThresholdPercent: 75
```

Use `replace:` when you want to replace the array entirely. `append:` does the same as `update:` here; it's deprecated, and the build warns when an overlay uses it.

### Replace a Value

Swap the whole value at a target that exists, with no merging. This is a custom extension. Where `update:` merges an object into the one already there, `replace:` drops what was there:

```yaml
- target: $.Person.properties.address
  description: Use a plain address string
  replace:
    type: string
    description: The full mailing address.
```

`replace:` can be a `$ref` to a value in another file, read relative to the overlay's file, with a JSON Pointer after `#` to a value within it, such as `#/$defs/Address`. A `$ref` that can't be read stops the build:

```yaml
- target: $.Person.properties.address
  description: Load the address schema from a separate file
  replace:
    $ref: ./schemas/address.yaml#/Address
```

### Add a New Key

Create a new key at a path that must not already exist. This is a custom extension. Unlike `update:`, `add:` is a strict create — if the key is present, it stops the build, saying to use `update` or `replace`, rather than overwriting it. The primary use case is composition overlays, where you want an accidental collision with a baseline key to stop the build rather than silently clobber it.

**Add a new top-level composition:**
```yaml
x-domain: intake
actions:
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
x-domain: intake
actions:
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
x-domain: intake
actions:
  - target: $.compositions.applicationReview.panel.include.caseNotes
    description: Add case notes to every section panel
    add:
      resource: case-notes
      bind: applicationId
```

`add:` navigates the parent path strictly — it does not auto-create intermediate keys. If the parent does not exist, the build stops. If the key already exists, the build stops, saying to use `update` or `replace`. Use `update:` to merge into or create intermediate structure; use `add:` when the key must be new. For adding to arrays, use `update:` instead.

`add:` can be a `$ref` to a value in another file, as `replace:` can, read relative to the overlay's file. A `$ref` that can't be read stops the build:

```yaml
x-domain: intake
actions:
  - target: $.compositions.fosterCareHistory
    description: Load composition definition from a separate file
    add:
      $ref: ./compositions/foster-care-history.yaml
```

## Composition Overlays

States extend a domain's composition config with an overlay like any other, naming the domain with `x-domain`, as in the examples above ([Naming what an overlay changes](#naming-what-an-overlay-changes)). See [Resource Composition](../concepts/resource-composition.md#overlay-extensibility) for the full pattern.

The overlay file uses the standard `overlay: 1.0.0` header so the resolver treats it as an overlay rather than a base composition file. Use `add:` for new keys so an accidental collision with a baseline key stops the build rather than silently overwriting it.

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

The resolver automatically routes each action to the correct file based on which file contains the target path. Name the overlay's context with `x-domain` when the same path exists in another context's files ([Naming what an overlay changes](#naming-what-an-overlay-changes)).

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
  update:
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
- target: $.procedures[?(@.id == 'assignToQueue')].steps
  description: Replace queue assignment with county-based routing
  replace:
    - set: {field: queueId, value: $countyQueue.id}
```

**Add a new event subscription:**

```yaml
- target: $.machines[?(@.object == 'Task')].on
  description: React to county transfer events
  update:
    - type: case-management.case.county_transferred
      steps:
        - call: assignToQueue
```

## Relationship Configuration

FK fields in the base specs are plain string IDs. States can declare how related resources are represented by adding `x-relationship` to FK fields via overlays. The resolver transforms the spec at build time based on the chosen style.

### Available styles

| Style | Description | Status |
|-------|-------------|--------|
| `links-only` | Adds a `links` object with URIs to related resources | Implemented |
| `expand` | Adds the related object beside the FK field, which stays, resolved at build time | Implemented |
| `include` | JSON:API-style sideloading in an `included` array | Planned |
| `embed` | Always inline related resources in the response | Planned |

### Setting a global default

Set `relationships.style` in the set's `blueprint.yaml` — see [Settings](contract-sets.md#settings). It applies to response schemas only: request body schemas (POST/PUT/PATCH) always keep plain scalar FKs. A per-field `style` overrides it, and is honored wherever it appears. When it's omitted, fields with no per-field `style` are left as-is.

### Per-field configuration

Add `x-relationship` to specific FK fields via overlay actions. Per-field `style` overrides the global default:

```yaml
x-domain: workflow
actions:
  - target: $.components.schemas.Task.properties.assignedToId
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
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: "$"
    description: Callers sign in with OpenID Connect
    update:
      bearerAuth:
        type: openIdConnect
        openIdConnectUrl: https://login.example.gov/.well-known/openid-configuration
```

### Environment Overlays

An environment's overlay, in the same format, is applied at release rather than at build, changes only how that environment's callers sign in, and is kept apart from the set's overlays; see [Release](../concepts/build-and-release.md#7-release) for it and for writing a value that differs by environment as a `${NAME}` placeholder.

### Naming what an overlay changes

An action's `target` is a path within a document, so an overlay says which document it means in one of three ways:

- **A context, with `x-domain`.** Each action applies to the one document in that context where its path exists. Name a context's documents this way, a package's included: it keeps working however the package lays out its files. `x-domain` is an extension of ours, named as the Overlay Specification requires extensions to be.
- **A file, with `extends`.** The Overlay Specification's own field, naming the one document the overlay updates. Use it for a file no context owns, such as the framework's shared schemas and components, or where a context has two documents with the path. Name one of the set's own files by its path in the set, such as `components/common.yaml`, and a file from the framework or a contract package by its URL, such as `https://contracts.codeforamerica.org/core/components/security-schemes.yaml`: it matches the document with that URL or `$id`, wherever the build puts the file.
- **Neither.** Each action applies to the one document in the whole set where its path exists.

```yaml
overlay: 1.0.0
info:
  title: Program names
  version: 1.0.0
extends: components/common.yaml
actions:
  - target: $.Program.enum
    description: Replace program names with state terminology
    update:
      - snap
      - tanf
      - medicaid
```

An overlay has one or the other, not both, and one that changes several files or contexts is several overlays. An action that matches no document, or several, stops the build, listing every such action and what to name. It doesn't apply to nothing with a warning: an action that stops applying, because a package added a document with the same path, has to be noticed. `file:`, `files:`, `target-api` and `target-version` on an action stop the build too, each saying what to write instead.

An overlay changes contracts. It never changes another overlay, and it changes a package's `blueprint.yaml` only when it names one with `extends`; see the next section.

### Changing a package's blueprint.yaml

A set's overlay can change how a package it uses is configured, such as replacing one of the package's generators with the set's own. Name the package's `blueprint.yaml` with `extends`, by its path in the set:

```yaml
overlay: 1.0.0
info:
  title: Use our own tool generator
  version: 1.0.0
extends: packages/@x/assistant/blueprint.yaml
actions:
  - target: $.generators[?(@.phase == 'build:validate')]
    remove: true
```

Then list the set's own generator under `generators` in its `blueprint.yaml`. The build applies these overlays as it loads the set, before any generator runs, so every generator and validator reads each package as the set has it. Only the set's own overlays can do this: a package's overlay, or an overlay a generator returns, that extends a `blueprint.yaml` stops the build, since generators would already have read it.

## Creating a New Overlay

Copy an example overlay as a starting point, then add actions for each modification needed:

```bash
cp packages/safety-net-contracts/src/overlays/common-enums.yaml <your-overlay-dir>/my-enums.yaml
```

## Working with Shared Types

Shared types (Address, Name, etc.) live in `components/*.yaml` and are referenced by multiple API specs via `$ref`. There are two approaches to customizing them:

### Approach 1: Modify the shared type via overlay

Changes propagate to all specs that reference the type.

```yaml
# Add a field to Address — affects all APIs
extends: components/contact.yaml
actions:
  - target: $.Address.properties
    description: Add apartment/unit field to Address
    update:
      unit:
        type: string
        description: Apartment or unit number.
```

### Approach 2: Replace a $ref with an inline schema

Decouple from the shared type entirely. Use `replace` to swap a `$ref` for a custom inline schema; `update` would merge into the object and keep the `$ref`.

```yaml
extends: domains/intake/intake-openapi.yaml
actions:
  - target: $.components.schemas.Person.allOf.0.properties.address
    description: Use custom address format
    replace:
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

For `status` fields and other enums whose valid values come from a state machine, use [`x-enum-source`](../conventions/extensions.md) instead of hardcoding an `enum:` list. The build pipeline injects state IDs automatically, so state renames propagate to the OpenAPI spec without a manual overlay.

When renaming a field, check for references in:
- `*-state-machine.yaml` — CEL `if:` and `condition:` expressions, `set: {field:}` steps, context binding `from:` paths
- `*-compositions.yaml` — `bind:` field names and `fields:` display arrays
- `*-annotations.yaml` — dot-notation field paths (e.g. `application.programsAppliedFor[]`)
- `*-sla-types.yaml` — field names in CEL conditions (`pauseWhen` and the rest), read as `object.<field>`
- `*-metrics.yaml` — field names in CEL `filter` expressions, read as `item.<field>`

Cross-artifact validation runs automatically after overlays are applied as part of the build pipeline and catches these mismatches before deployment. See [Cross-Artifact Field Reference Validation](../../../blueprint-cli/docs/validation.md#cross-artifact-field-reference-validation) for the full rule set.

### Test After Changes

Always validate after modifying overlays:

```bash
npx blueprint-build --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>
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

### Target Not Found or in Several Files

The build stops with an error like one of these:

```
An overlay can't be applied:
  - Target $.Person.properties.foo does not exist in any file (action: "Add county field")
  - Target $.info.description exists in 2 files (domains/intake/intake-openapi.yaml, domains/eligibility/eligibility-openapi.yaml). Name the context the overlay changes with x-domain, or the one file with extends (action: "Describe the intake API")
```

**Cause:** No document has the target path, or more than one does and the overlay doesn't say which it means.

**Fix:** For a path that doesn't exist, check the document's structure and correct the path. For a path in several files, name the context with `x-domain` or the one file with `extends` at the overlay's top level ([Naming what an overlay changes](#naming-what-an-overlay-changes)).

### An Example No Longer Matches

The build stops with an error like this:

```
The overlays leave examples that don't match their schemas. Change each example with an overlay too, so it uses values the set accepts:
  - ApplicationExample1 in domains/intake/intake-openapi.yaml no longer matches its schema as the overlays change it: /channel: must be one of online, phone (changed by: The channels we offer)
```

**Cause:** An overlay changed a schema, here narrowing `channel` to the values the set uses, and an example in the same document still has a value the schema no longer accepts. Examples are documentation: the API reference shows them, and Try it sends a request example, so one the set doesn't accept is wrong for it.

**Fix:** Change the example in the same overlay:

```yaml
  - target: $.components.examples.TranscriptExample1.value.subjectType
    update: outside
```

### Overlay Not Applied

If your changes don't appear in built specs:

1. Re-run the build: `npx blueprint-build --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>`
2. Check the target path matches the file structure

### Validation Errors After Overlay

If validation fails after applying an overlay:

1. Check your overlay syntax is valid YAML
2. Ensure enum values are valid strings
3. Verify new properties have required fields (type, description)

## Reference

- [OpenAPI Overlay Specification](https://github.com/OAI/Overlay-Specification)
