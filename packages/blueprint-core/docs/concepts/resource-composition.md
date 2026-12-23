---
description: "One endpoint, declared rather than written, that assembles several resources into the shape a screen or export needs."
---

# Resource Composition

This document is the architecture reference for the resource composition pattern — the mechanism for declaratively defining composite views and associated composition-owned state resources across all Safety Net Blueprint domains. It covers the composition config format, assembly behavior, write path and links, field selection, filters, named views, derived fields, fragments, the three composite types (`view`, `sectionView` and `editable`), composition state management, and overlay extensibility. The design draws from GraphQL's type system and the Backend-for-Frontend (BFF) deployment pattern, applied server-side at config time.

## Overview

When the front end needs data from multiple resources, the conventional alternatives are: write a one-off assembly handler for each consumer, build and maintain a BFF service per consumer, or delegate assembly to the client through multiple API calls. The composition pattern is a fourth option — a declarative config that a generic runtime executes to assemble and return a purpose-built response, without bespoke code per consumer.

The design applies GraphQL's core idea server-side: a generic runtime executes against a schema declaration rather than a hand-written handler per query. Where GraphQL gives clients flexibility to declare their queries at request time, this pattern fixes the assembly in config at design time — states declare what each screen or export needs, and the runtime assembles it. The result is the BFF outcome (one tailored response per consumer) without a BFF service to build or maintain.

The machine-readable structure also enables front-end integration. A `sectionView` composition's section index, panel data, and embedded write-path links give a client (or a forms engine like FormIO or Salesforce Screen Flow) everything it needs to enumerate steps, pre-populate each one, and route edits — without any of that being hand-wired per screen.

The three components of the pattern:

1. **Composition config** (`*-compositions.yaml`) — the single source of truth for a composite view. Declares the composite type, which resources are assembled and how they are bound and filtered, which fields are included, where state is tracked, and what endpoint the composite is served at. The composite type (`view`, the default; `sectionView`; or `editable`) determines the endpoint structure and assembly behavior.
2. **Build pipeline** — reads composition configs at build time and generates an OpenAPI overlay adding all declared and derived endpoints to the spec — the OpenAPI document in the composition's domain that declares the resource its `resource:` names, whichever document that is — including composition state endpoints generated from `state:` declarations. Also injects `_links` into parent resource response schemas when `parentLink: true` is set.
3. **Assembly runtime** — a generic engine that executes the resource queries declared in the config and returns the assembled response at request time. The mock server is the reference implementation; production adopters provide their own.

## Composition config

Each domain that uses compositions declares them in a `{domain}-compositions.yaml` file alongside its OpenAPI spec. The build pipeline discovers all `*-compositions.yaml` files automatically.

Top-level structure:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/compositions-schema.yaml
domain: {domain}

compositions:  # required — named composition definitions
```

A composition definition:

```yaml
compositions:
  {compositionId}:
    compositeType: view            # optional; view (default), sectionView or editable
    resource: {SchemaName}         # required; by schema name in this file's domain, e.g. ApplicationMember; collection → array, singleton → object
    bind: {fieldName}              # optional; field on child matching parent ID; list for compound joins
    filter: "..."                  # optional; CEL expression, always applied
    fields: [field, field as alias]  # optional; field projection; omit for all fields
    flatten: true                  # optional; default false; promotes fields to parent level
    links: true                    # optional; default false; generates _links.self per item
    missing: empty                 # optional; singleton only; returns {} instead of null when not found
    include:                       # optional; nested resource queries included in the response
      {key}:
        resource: ...              # supports bind, filter, fields, flatten, links, missing, include
        bind: ...
    derives:                       # optional; domain-scoped expressions (see Derived fields)
    endpoint:                      # required for consumer-facing compositions
      path: /applications/{applicationId}/{compositionId}
      methods: [get]               # optional; default [get]
      parentLink: true             # optional; default false
    state:                         # optional; sectionView only; generates composition state endpoints
      schema:
        name: {SchemaName}         # PascalCase — drives generated OpenAPI schema names
        type: object
        properties:
          {field}: ...             # standard JSON Schema; default: values are applied on GET
      methods: [put, patch]        # optional; default [put, patch]; GET always included
      flatten: true                # optional; default false
```

## Resource binding and assembly

Resource binding connects a child resource to its parent context. The `bind:` field names a field on the child resource that matches the parent's ID. The value resolves from the **bind context** — a scope chain that grows as the assembly tree deepens:

- Root level: URL path parameters and auth context (`$auth.userId`)
- Nested `include:` nodes: parent resource fields plus all inherited context from above

For compound joins (e.g., a resource keyed by both `memberId` and `programId`), `bind` accepts a list of field names:

```yaml
include:
  benefits:
    resource: MemberBenefit
    bind: [memberId, programId]
```

Auth-scoped bindings use `$auth.*` references:

```yaml
bind: $auth.userId
```

Query parameters are not bind sources — use `filter:` for conditional logic.

**Collection vs singleton inference** — consistent with GraphQL's type system: a resource with a collection endpoint returns an array; a resource with a singleton endpoint returns an object. The distinction is inferred from the resource definition, not declared.

**Missing records** — collections return `[]` by default when no records match. Singletons return `null` by default; `missing: empty` returns `{}` instead. Applies at any node level.

## Field selection

`fields:` is an optional list of field names from the source resource. Omitting it includes all fields — equivalent to GraphQL's `fields: [*]`, which is also accepted explicitly.

Fields support dot notation for nested properties. A dot-notation path projects the resolved value, preserving the nested structure up to the top-level key:

```yaml
fields: [id, person.firstName, person.lastName, roles]
```

Fields also support aliasing for cases where the target consumer expects a specific name or where flattening would produce a conflict:

```yaml
fields: [firstName, applicationId as clientApplicationId]
```

Field names are validated against the source resource schema at build time. Applies at any node level independently.

**Exception — `sectionView` index:** The index applies a different default: sections without `index:` appear as link-only entries. See [sectionView](#sectionview).

## Filters

CEL expressions on `filter:` are evaluated per record at read time, reading the record as `item`, as a metric filter and a `where:` do. Reading a field the record doesn't have is an error, and the record isn't returned; test for one with `has(item.field)`. Filters are read-only — they do not constrain writes or affect generated link URLs. Multiple filters compose: a node's `filter:` and a named view's `filter:` both apply (AND semantics).

```yaml
filter: "item.status == 'active' && 'primary_applicant' in item.roles"
```

The same resource can back multiple named compositions with different filters (e.g., `earned` and `unearned` both backed by `member-incomes`).

## Flatten

`flatten: true` removes the composition key from the output and promotes the node's fields to the parent level.

For singleton resources, the object's fields are spread into the parent. For collection resources, the first matching item is spread; `bind` or `filter` is required when flattening a collection.

```yaml
# Config
include:
  primaryAddress:
    resource: ApplicationAddress
    bind: applicationId
    filter: "item.type == 'primary'"
    flatten: true
    fields: [street, city, state, zip]
```

```json
// Output — street/city/state/zip promoted to root level, no 'primaryAddress' wrapper
{
  "id": "app-123",
  "street": "123 Main St",
  "city": "Springfield"
}
```

`flatten` is mutually exclusive with `links` — a flattened node has no wrapper key to attach links to.

## Write path and links

`links: true` on a node generates `_links.self` on each item using the URL from the resource's spec-declared endpoint. For nested collection includes, `links: true` wraps the array as `{ items: [...], _links: { self: "collection-url" } }`, providing both item-level and collection-level URLs.

`links: true` is validated at build time against the resource's spec-declared GET endpoint. `links` does not cascade — each node opts in independently.

`parentLink: true` on an `endpoint:` declaration is distinct from node-level `links: true`. It injects `_links.{compositionId}` into the **parent resource's** GET by ID response — making the composition discoverable from the parent record. The corresponding `_links` property is added to the parent resource's response schema at build time.

```json
// GET /applications/{id}
{
  "id": "...",
  "_links": {
    "applicationReview": "/applications/abc-123/review"
  }
}
```

## Search and filtering

Composition panel and index endpoints support the same search, pagination, and sort params as other list endpoints in the blueprint. The specific params depend on the state's configured search capability — see the [search syntax conventions](../conventions/resources.md) (`search_syntax`) for the baseline approach.

Runtime filtering (e.g. "items where a field matches a value") is expressed through these params. Annotation-based filtering (e.g. "elements relevant to a given program") is a client-side concern — see the [Contract Metadata](contract-metadata.md) architecture doc.

Composition nodes support `filter:` expressions for structural assembly rules: conditions that always apply regardless of how the endpoint is queried (e.g. "only primary applicants", "only records matching this section"). These are distinct from runtime search — they are not exposed as query parameters and cannot be overridden by callers. See [Filters](#filters).

## Derived fields

Derived fields add computed values to assembly output without a separate resource or state machine step. They are declared in the composition config and evaluated at read time.

```yaml
derives:
  memberComplete: "has(firstName) && has(lastName) && has(dateOfBirth)"
  collectionHasData: "items.size() > 0"

compositions:
  memberSummary:
    resource: ApplicationMember
    bind: applicationId
    derive:
      complete: { $ref: '#/derives/memberComplete' }  # reuse from derives map
      hasData: "items.size() > 0"                     # inline expression
```

**Scope inference** — the runtime determines evaluation scope from the expression:
- Expression references `items` → **collection scope**: evaluated once against the full item array; result is a top-level field on the assembled response
- Expression does not reference `items` → **item scope**: evaluated per item; result added as a new field on each item

Expressions use the same CEL syntax as state machine conditions. Derived fields are runtime-only and are not emitted into the static OpenAPI schema. For field-level derived expressions on individual schema properties, see [`x-derived`](../conventions/extensions.md).

## Composition state

A `sectionView` composition can declare an owned `state:` resource that the framework creates, persists, and exposes as a first-class resource with generated endpoints and schemas.

**Schema.** `schema:` declares the client-writable fields inline in the composition config. The `name` field (PascalCase) drives generated OpenAPI schema names; `properties` follows standard JSON Schema with `default` values applied on GET for unwritten fields. The build pipeline generates `{Name}Writable` (request body) and `{Name}` (full read response) in `components/schemas`. The framework adds the following fields to the read schema automatically:

- `id` (UUID) — system-generated
- `createdAt`, `updatedAt` — standard timestamps
- Key fields from bind context: URL path parameters; `section` in a `sectionView`; the section item's ID (e.g., `memberId`) for collection-backed sections

Declaring any framework-added fields in the composition schema is a validation error.

**Naming.** The resource name is derived from the `schema.name` field: PascalCase → camelCase response key → kebab-case path segment. `ReviewProgress` → `reviewProgress` → `review-progress`.

**Generated endpoints.** Path is derived from the parent resource path plus the kebab-case resource name. For a `sectionView` state, the section is also part of the path. When the section resource is a collection, the item's ID is appended — one record per item:

```
GET|PUT|PATCH /applications/{applicationId}/review-progress/{section}
GET|PUT|PATCH /applications/{applicationId}/review-progress/{section}/{memberId}
```

GET always returns current state, using JSON Schema `default` values for unwritten fields. PUT replaces the full writable state; PATCH updates individual fields. POST and DELETE are not supported — the framework manages the record lifecycle.

For `sectionView` compositions, the cross-section collection endpoint is intentionally not generated — state is accessed per section, not as a cross-section aggregate.

**Placement.** `state:` is allowed only on a `sectionView`, at its root or on a section (applying only to that section). Granularity is auto-inferred: singleton-backed sections get one state record per section; collection-backed sections get one record per item.

**State machines.** A state machine can govern a `state:` resource following the same convention as other resources.

**State initialization.** Who creates initial state records is a domain concern configured in the state machine, not something the composition framework handles automatically.

## sectionView

The `sectionView` composite type models the named-section navigation pattern: a set of named sections accessible at an index endpoint, each individually addressable at a derived panel endpoint. Each section is backed by a different resource type — designed for heterogeneous content organized into named views (e.g., identity, income, household on a caseworker review screen).

```yaml
compositions:
  applicationReview:
    compositeType: sectionView
    resource: Application
    endpoint:
      path: /applications/{applicationId}/review
      parentLink: true
    state:
      schema:
        name: ReviewProgress
        type: object
        properties:
          status: { type: string, enum: [not_started, in_progress, complete, flagged], default: not_started }
          notes: { type: [object, "null"], additionalProperties: true }
      methods: [put, patch]
    sections:
      identity:
        resource: ApplicationMember
        bind: applicationId
        index:
          filter: "'primary_applicant' in item.roles"
          fields: [name, dateOfBirth]
      household:
        resource: ApplicationHousehold
        bind: applicationId
      income:
        resource: ApplicationMember
        bind: applicationId
        index:
          fields: [*]
    panel:
      include:
        verifications:
          resource: Verification
          bind: applicationId
          filter: "item.category == section.name"
```

**Section index** (`GET /applications/{applicationId}/review`)

The index is a navigation surface — sections default to link-only (`{ name, href }`), the opposite of the all-fields default for views and panels. `index:` opts into embedded data per section: `index: { fields: [...] }` embeds those fields; `index: { fields: [*] }` embeds all fields. The `href` pointing to the panel endpoint is always included, generated automatically from the endpoint path and section name.

**Panel** (`GET /applications/{applicationId}/review/{sectionName}`)

Field and link defaults match views: all fields unless `fields:` is declared on the section, no links unless `links: true` is set. Path is derived: `{endpoint.path}/{$section.name}` — not declared separately. Assembles the matching section's resource plus everything in `panel.include:`. `section.name` in filters resolves to the path parameter value. The section's `state:` fields are included automatically.

**Enum byproduct.** Section keys in `sections:` generate a named enum type at build time, emitted into the companion schemas file. The name is derived from the composition key: PascalCase + `Sections` suffix (`applicationReview` → `ApplicationReviewSections`). This eliminates manually maintained enums whose valid values are defined by the composition's section structure.

## editable

The `editable` composite type is a composition a client can change as well as read. It's the records that change together, what domain-driven design calls an aggregate: an application with its members and incomes, for example. The client sends a JSON Patch (RFC 6902) to change any of them in one request.

```yaml
compositions:
  applicationDetails:
    compositeType: editable
    resource: Application
    include:
      members:
        resource: ApplicationMember
        bind: applicationId
      incomes:
        resource: ApplicationIncome
        bind: applicationId
    endpoint:
      path: /applications/{applicationId}/details
      parentLink: true
```

**Generated operations.** The build generates a GET and a PATCH at the endpoint path (`getApplicationDetails`, `updateApplicationDetails`). The PATCH takes `application/json-patch+json` and requires an `Idempotency-Key`.

**Response shape.** The root record sits under its resource name with a lowercase first letter (`application`). Each collection include is an object keyed by record id, so a patch path such as `/incomes/{incomeId}/amount` names the same record however the list changes. A singleton include is one record or null.

```json
{
  "application": { "id": "abc-123", "status": "draft" },
  "members": { "m-1": { "id": "m-1", "firstName": "Rosa" } },
  "incomes": { "i-1": { "id": "i-1", "memberId": "m-1", "amount": 1100 } }
}
```

**What it leaves out.** Records come whole. There's no `fields`, `filter` or `flatten`, and includes don't nest, because a patch has to see every record and know whose field it names. There's no `sections`, `panel` or `state`.

**Applying a patch.** The server applies the patch to the document, works out which records it adds, changes and removes, and makes each change through that record's own operation (`createApplicationMember`, `updateApplicationIncome`, `deleteApplicationMember`), as the caller. Each operation's permissions, guards, `readOnly` fields and events apply. The patch is kept whole or not at all: if any change is refused, nothing is saved and no events are sent.

- **New records.** A change may add a record under an id the client app chooses (`/members/{newId}`), and another change in the same patch may name it. A create takes an optional `id` for this (`NewId` in core's base contracts), and refuses one that's already taken with 409.
- **Removed records.** Removing a record deletes it through its delete operation. Records that refer to it go with it where their reference declares `onDelete: cascade` (see [x-relationship](../conventions/extensions.md)); otherwise the delete is refused with 409.
- **Errors**, as RFC 5789 sets out: 400 for a body that isn't a JSON Patch, 415 for another media type, 409 when the data changed since it was read (a `test` fails, a path names nothing, or a record's state refuses its change), and 422 for a change the record's own operation would refuse.

## Overlay extensibility

States extend composition configs with an overlay that names the domain with `x-domain` ([Naming what an overlay changes](../guides/overlay-guide.md#naming-what-an-overlay-changes)).

Overlay files use the standard `overlay: 1.0.0` header and the same JSONPath-targeted action format as OpenAPI overlays:

```yaml
# overlays/california/intake-compositions.yaml
overlay: 1.0.0
info:
  title: California intake composition overlay
  version: 1.0.0
x-domain: intake
actions:
  - target: $.compositions.fosterCareHistory
    description: Add a California-specific foster care history composition
    add:
      resource: FosterCareRecord
      bind: applicationId
      endpoint:
        path: /applications/{applicationId}/foster-care-history
      fields: [id, memberId, status, placementDate, exitReason]
```

Use `add:` for any new key — it creates only if absent, and stops the build rather than silently overwriting. Use `update:` to merge into an existing node. Use `remove:` to drop a baseline element that does not apply.

Overlay `add:` values can reference external files via `$ref` — useful when a state-specific composition is large enough to warrant its own file rather than being inlined in the overlay:

```yaml
x-domain: intake
actions:
  - target: $.compositions.fosterCareHistory
    add:
      $ref: './compositions/foster-care-history.yaml'
```

`add:` creates a key only if absent, and stops the build rather than silently overwriting. Common targets in a composition file:

| What to add | Target path |
|---|---|
| New composition | `$.compositions.{name}` |
| Section in a sectionView | `$.compositions.{name}.sections.{sectionName}` |
| Include node in a composition | `$.compositions.{name}.include.{key}` |
| Include node in a panel | `$.compositions.{name}.panel.include.{key}` |
| Named view | `$.compositions.{name}.views.{viewName}` |

See the [Overlay Guide](../guides/overlay-guide.md#add-a-new-key) for the full `add:` reference.

For `sectionView` compositions, each new section added via overlay automatically appears in the section index, is individually addressable at the derived panel path, and its key is added to the generated enum.

See the [Overlay Guide](../guides/overlay-guide.md#composition-overlays) for a full example and the `add:` operation reference.

## Artifact locations

| Artifact | Location |
|---|---|
| Domain composition configs | `packages/safety-net-contracts/src/domains/{domain}/{domain}-compositions.yaml` |
| Compositions config schema (JSON Schema for the config format) | `packages/blueprint-core/base-contracts/schemas/compositions-schema.yaml` |
| State machines for `state:` resources | `packages/safety-net-contracts/src/domains/{domain}/{domain}-state-machine.yaml` |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Declarative config over hand-authored endpoints](../decisions/resource-composition-0001-declarative-config-over-hand-authored-endpoints.md) | A generic runtime executing against config — the GraphQL model applied server-side — replaces per-consumer endpoint code and eliminates BFF proliferation. |
| 2 | [Hypermedia links in composition responses](../decisions/resource-composition-0002-hypermedia-links-in-composition-responses.md) | First use of `_links` in the blueprint — composition responses surface write paths to assembled sub-resources, opt-in per node. |
| 3 | [compositeType as a named discriminant](../decisions/resource-composition-0003-compositetype-as-a-named-discriminant.md) | Explicit `compositeType` field selects assembly behavior rather than inferring it from config shape. |
| 4 | [sectionView: navigation index with derived panels](../decisions/resource-composition-0004-sectionview-as-a-first-class-composite-type.md) | Section index defaults to link-only — a navigation surface — with panel paths derived from section keys. |
| 5 | [Composition-owned state](../decisions/resource-composition-0005-composition-owned-state.md) | State resources tracking composition-level progress are declared within the composition config and generated alongside the composite endpoints. |
| 6 | [Section keys as URL path segments](../decisions/resource-composition-0006-section-keys-as-url-path-segments.md) | Panel paths are derived from section key names; no separate path declaration per section. |
| 7 | [Runtime filtering via standard search params](../decisions/resource-composition-0007-runtime-filtering-via-standard-search-params.md) | Composition endpoints support the state's configured search, pagination, and sort params — consistent with other list endpoints. |
| 8 | [parentLink for composition discovery](../decisions/resource-composition-0008-parentlink-for-composition-discovery.md) | `_links.<compositionId>` injected into parent resource responses — clients navigate via links rather than hardcoding paths. |
| 9 | [Static per-section panel paths](../decisions/resource-composition-0009-static-per-section-panel-paths.md) | Each section gets its own path entry; enables per-section sort configuration via `x-sortable`. |
| 10 | [Compositions for other domains](../decisions/resource-composition-0010-compositions-for-other-domains.md) | The owning domain serves a composition another domain needs, named for what it holds; the reader maps it into its own model if its vocabulary differs. |

---

## References

- [Composition config schema](../../base-contracts/schemas/compositions-schema.yaml)
- [Intake composition config](../../../safety-net-contracts/src/domains/intake/intake-compositions.yaml)
- [Build and Release](build-and-release.md)
- [Behavioral Contract DSL](behavioral-contract-dsl.md)
- [Intake Domain](../../../safety-net-contracts/docs/intake-architecture.md)
