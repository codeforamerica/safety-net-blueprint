# OpenAPI Extensions (x- Extensions)

All `x-` extensions used in Safety Net Blueprint contract artifacts, listed alphabetically.

Extensions fall into two categories:

- **Spec extensions** — appear inside `*-openapi.yaml` files, on schemas, operations, or info nodes
- **Overlay extensions** — appear on an overlay, beside the OpenAPI Overlay Specification's own fields: `x-domain`, naming the context the overlay changes

Settings for a whole contract set — `capabilities`, `events.source`, `relationships.style`, `casing`, `pagination.style` and `search.style` — aren't extensions. They're fields of the set's `blueprint.yaml`; see [Settings](../guides/contract-sets.md#settings).

What each extension may hold is defined in JSON Schema, one definition per extension named for it, in the framework's [`defs/extensions.yaml`](../../packages/blueprint-core/base-contracts/defs/extensions.yaml), known by `https://blueprint.codeforamerica.org/core/defs/extensions.yaml`. Validation checks every `x-` field a contract has against the definition of that name, and reports one that doesn't match (`extension-shape`). An `x-` field the file doesn't define, a package's own, isn't checked. Where an extension may go, and what it must agree with in other contracts, a definition can't say; those are checked as each section below describes.

The machine-readable catalog is in [`docs/conventions/`](../conventions/) under `x_extensions`.

---

## Summary

| Extension | Category | File type(s) | Location within file |
|---|---|---|---|
| `x-api` | Spec | `*-openapi.yaml`, `*-asyncapi.yaml` | `info` level |
| `x-data-classification` | Spec | `*-openapi.yaml` | Schema property (on fields holding regulated data) |
| `x-derived` | Spec | `*-openapi.yaml` | Schema property (on computed fields) |
| `x-domain` | Spec + Overlay | `*-openapi.yaml`, overlays | `info` level or operation level; an overlay's top level |
| `x-enum-source` | Spec | `*-openapi.yaml` | Schema property (on string fields with contract-derived enum values) |
| `x-relationship` | Spec | `*-openapi.yaml` | Schema property (FK fields) or operation level (generated endpoints); the set's default style is `relationships.style` in its `blueprint.yaml` |
| `x-sortable` | Spec | `*-openapi.yaml` | List operation level |
| `x-status` | Spec | `*-openapi.yaml` | `info` level or operation level |
| `x-unique-keys` | Spec | `*-openapi.yaml` | A component schema's top level (a resource's schema) |

---

---

## x-data-classification

**File type:** `*-openapi.yaml` — schema property level, on fields holding regulated data.

Marks a field that holds sensitive or regulated data, so an adapter knows which safeguards apply to it. The blueprint says which fields are sensitive; how a state protects them — encryption, masking in logs, access control — is the state's infrastructure, not the contract.

The value is a list of one or more of:

| Value | Data |
|---|---|
| `pii` | Personally identifiable information: names, SSNs, dates of birth, addresses |
| `fti` | Federal tax information received from the IRS |
| `phi` | Protected health information |

```yaml
ssn:
  type: string
  x-data-classification: [pii, fti]
medicareEnrollmentStatus:
  type: string
  x-data-classification: [phi]
```

Each value's governing law and safeguarding requirements are in [conventions/extensions.yaml](../conventions/extensions.yaml).

---

## x-derived

**File type:** `*-openapi.yaml` — schema property level, on computed read-only fields.

Declares a CEL expression that the mock server evaluates at read time to populate the field. The expression reads the current resource record as `object`, as a guard does. Fields annotated with `x-derived` are implicitly read-only — no need to also declare `readOnly: true`.

```yaml
# users-openapi.yaml
userId:
  type: string
  format: uuid
  x-derived: "object.id"
  description: Alias for id, used in JWT claims context.
```

**CEL context:**

| Variable | Value |
|---|---|
| `object` | The full resource record being returned |

**Evaluation scope:** item-scope only — the expression is evaluated once per record. Collection-scope expressions (operating across the full result set) are not currently supported.

**Supported expressions:** any CEL, evaluated by a spec-compliant implementation (`@bufbuild/cel`): `object.programsAppliedFor.size()`, `has(object.middleName) ? object.middleName : ""`. An expression that does not evaluate — a field the record does not have, say — leaves the field out of the response, and the mock server logs why.

The mock server evaluates `x-derived` fields on all response paths: GET single, GET list, POST create, and PATCH update.

---

## x-domain

**File type:** `*-openapi.yaml` and `*-asyncapi.yaml` — `info` level (entire API) or operation level (multi-domain specs). Required on every OpenAPI and AsyncAPI document.

The business domain this API belongs to. Enables filtering, domain-specific documentation generation, and future folder reorganization without changing file locations.

A domain is never inferred from a document's folder or filename. Other documents that belong to a domain — state machines, rules, compositions, annotations, registries, config, mock data and the like — declare it as a top-level `domain`. Shared building blocks, such as common schemas, components and state machine libraries, declare none.

```yaml
# workflow-openapi.yaml
info:
  title: Workflow Service API
  x-domain: workflow
```

A contract set's domains are the ones its OpenAPI, AsyncAPI and rules documents declare; there is no separate list. Every other document attaches to one of those domains, and one naming a domain none of them declare fails validation.

A domain's documents are its own API, whatever their files are named: intake's OpenAPI document and its rules document are both intake's API. A domain can also declare more APIs within it ([`x-api`](#x-api)). The domain has one address, `${INTAKE_URL}`, one client and one API reference page with all of its APIs, and routing names its own API by the domain.

**On an overlay,** at its top level, `x-domain` names the context the overlay changes: each action applies to the one document of that context where its path exists. See [Naming what an overlay changes](../guides/overlay-guide.md#naming-what-an-overlay-changes) for when to use it.

```yaml
# overlays/subject-types-communication.yaml
overlay: 1.0.0
info:
  title: Subject types for communication
  version: 1.0.0
x-domain: communication
actions:
  - target: $.components.schemas.TranscriptWritable.properties.subjectType
    update: { enum: [interview, chat] }
```

---

## x-api

**File type:** `*-openapi.yaml` and `*-asyncapi.yaml` — `info` level. Optional.

An API of its own within the document's domain, for a part of the domain deployed apart from the rest. Without it, a document belongs to its domain's own API, as nearly every document does. Use it when a part of a domain runs somewhere else: communication's transcription sessions run in the page, where the microphone is, apart from the transcripts they fill, so the sessions' documents, and their adapter's, declare `x-api: transcription-sessions`.

```yaml
# communication-transcription-sessions-openapi.yaml
info:
  title: Transcription sessions
  x-domain: communication
  x-api: transcription-sessions
```

An API declared within a domain gets its own events document (`communication-transcription-sessions-events-asyncapi.yaml`) and receive operations (`communicationTranscriptionSessionsReceives…`), and routing names it with its domain: `domain: communication`, `api: transcription-sessions`. Its operations are still in its domain's client and on its domain's API reference page. Its adapter's address is named for both: `${COMMUNICATION_TRANSCRIPTION_SESSIONS_ADAPTER_URL}`.

The name is lower case with dashes, unique within its domain; validation refuses any other (`invalid-api-name`).

---

## x-environments

**Removed.** It kept a node only in the environments it listed. What differs in one environment is now released for it: a value as a `${VAR}` its env file fills in, and how callers sign in in its overlay — see [Release](build-and-release.md#7-release). Validation warns where `x-environments` remains, and the node is kept in every environment.

---

## x-events

**Removed.** It declared an API's events beside AsyncAPI, and nothing read it. The events an API sends are now generated into an AsyncAPI document beside it, from its resources and each attached state machine's `emits:` — see the [events conventions](../conventions/events.yaml). Validation warns where `x-events` remains.

---

## x-enum-source

**File type:** `*-openapi.yaml` and JSON Schema files — on a string schema property, or on a named string schema such as `$defs.Domain`, whose valid values come from another contract artifact.

Declares that a field's enum values are derived from another contract (state machine, SLA types, a registry, the set's domains) rather than hardcoded in the spec. The build writes the values as the field's `enum`, keeping the spec in sync without duplication, and keeps the annotation beside them, so the build still says where they come from.

States and SLA types come from the annotated document's own domain: a machine's name is unique only within its domain, and a domain with none of its own gets no enum and a warning. A schema that belongs to no domain, such as the framework's shared SLA schema, leaves the field open, and each domain that uses it lists its own values where it does. Registries and `domains` come from the whole set.

**String form** — for single-machine state files or SLA types:

```yaml
# workflow-openapi.yaml (one Task machine)
status:
  type: string
  x-enum-source: states[].id
  description: Current lifecycle state. Valid values injected from workflow-state-machine.yaml.

# workflow-openapi.yaml: the framework's SlaInfo, narrowed to workflow's own SLA types
slaInfo:
  type: array
  items:
    allOf:
      - $ref: "https://blueprint.codeforamerica.org/core/components/sla.yaml#/SlaInfo"
      - properties:
          slaTypeCode:
            x-enum-source: slaTypes[].id
```

**Object form** — when the domain has several machines and you need to scope enum values to one of them:

```yaml
# intake-openapi.yaml (Application machine in intake-state-machine.yaml)
status:
  type: string
  x-enum-source:
    source: states[].id
    machine: Application
  description: Current lifecycle status. Valid values injected from intake-state-machine.yaml.

# schemas/domain/intake.yaml (Verification machine in the same file)
status:
  type: string
  x-enum-source:
    source: states[].id
    machine: Verification
  description: Current status of the verification obligation.
```

**Registry form** — the entry ids of the field's own domain's registry of a type, from every file of it, sorted, so a list several files contribute to, such as a package's and the set's, is written nowhere as one:

```yaml
# communication-transcripts-openapi.yaml
provider:
  type: string
  x-enum-source:
    registry: transcription-services
```

A contract set adds a value with a registry file of its own; the framework's file is not edited.

**`domains`** — the domains the set defines, those its OpenAPI, AsyncAPI and rules documents declare, sorted:

```yaml
# blueprint-core/base-contracts/defs/enums.yaml
Domain:
  type: string
  x-enum-source: domains
```

**Fields (object form):**

| Field | Required | Description |
|---|---|---|
| `source` | Yes | Collection expression — same syntax as the string form: `states[].id` or `slaTypes[].id` |
| `machine` | No | Object name of the machine to scope to (matches `machines[].object` in the state machine file). When omitted, all states across all machines are pooled. |

**Why this matters for enum drift:** without `x-enum-source`, state IDs must be duplicated in both the state machine and the OpenAPI `enum:` list. When a state is renamed or added via overlay, the OpenAPI enum silently goes stale — the mismatch only surfaces at runtime. `x-enum-source` eliminates the duplication: the state machine is the single source of truth and the built OpenAPI spec stays in sync automatically. See [Cross-Artifact Impact of Field Renames](../guides/overlay-guide.md#cross-artifact-impact-of-field-renames).

---

## x-relationship

**File type:** `*-openapi.yaml` — schema property level (FK fields) or operation level (generated endpoints).

Declares a relationship between a spec element and another contract artifact. Used in two contexts:

- **FK fields** (`type: fk`, the default): annotates a UUID foreign-key field to identify the related resource. Recommended on all fields that end in `Id` and have `format: uuid`.
- **Generated operations** (`type: state-machine-action | ruleset | composition`): injected by the build pipeline to record which contract artifact produced the endpoint. Enables the explorer and other tooling to link endpoints back to their source artifacts bidirectionally. A generated operation documents its source artifact; servers serve it from that artifact — the mock serves a transition from its state machine, a ruleset from its rules document, a composition from its compositions document — never from the operation itself, so each route has one source.

- **APIs and operations answered outside the contracts** (`type: external`): something outside the contract set answers them, such as a state's adapter. At an OpenAPI or AsyncAPI document's root it makes the whole API answered outside the contracts, such as an adapter, which core's `doc.adapter` reports. An adapter's OpenAPI document is named `<domain>-adapter-openapi.yaml`, and validation warns when that name and the mark disagree. On a single operation it marks just that one, in an API that otherwise isn't. Servers built from the contracts don't answer it themselves: the mock answers it only with an HTTP stub, or sends it where routing says, and otherwise with 501. `blueprint-build --domain` or `--capability` writes it on every operation of an API kept only because a chosen API calls it, so its contract is there and its behavior isn't. It takes `type` and nothing else: the operation's API declares its domain in `info.x-domain`, and there is no artifact to name.

```yaml
# An adapter's document: every operation is external
openapi: 3.1.0
x-relationship:
  type: external

# One operation of an otherwise ordinary API
/credentials:
  post:
    operationId: requestCredentials
    x-relationship:
      type: external
```

Omitting `type` is equivalent to `type: fk` for backward compatibility.

**Polymorphic references** (`resource: Polymorphic`) name a record whose resource is given by a type field beside the id, such as a document link's `subjectType` and `subjectId`. The reference names that field with `discriminator.propertyName`, borrowing OpenAPI's discriminator vocabulary. The type field is an enum, and each value names a resource in the reference's own domain by its name in snake_case (`application_member` → `ApplicationMember`), as OpenAPI's discriminator takes a value as a schema's name, unless `discriminator.mapping` names a resource for it, as an FK does (`{ resource, domain }`, with `domain` left out for the reference's own), or `External` for something outside the contracts. Validation fails for a type field that isn't an enum or a value that names nothing. A framework reference, whose resources only a contract set knows, gets its enum from the set's overlay, with a mapping for each value from another domain. A polymorphic reference is then checked on write and reached by `onDelete` like any other.

```yaml
subjectType:
  type: string
  enum: [member, income, case]
subjectId:
  type: string
  format: uuid
  x-relationship:
    resource: Polymorphic
    discriminator:
      propertyName: subjectType
      mapping:
        member: { resource: ApplicationMember }               # income → Income by name
        case: { resource: Case, domain: case-management }     # another domain's
    onDelete: cascade
```

**What deleting the named record does** (`onDelete`, FK fields only). Each FK field says what happens to its record when the record it names is deleted, as SQL's referential actions and OData's `OnDelete` do. With `onDelete: cascade`, the record is deleted too, and so are the records a cascade reaches from it. Without `onDelete`, the delete is refused with `409` while any record names it, which is OData's `None`. A record with several FK fields declares each separately: an income deleted with its member is also deleted with its application, because its `applicationId` and its `memberId` each say `cascade`. `External` references have no `onDelete`: there's no record here to delete.

```yaml
# FK — same-domain reference (type omitted, defaults to fk)
queueId:
  type: string
  format: uuid
  description: Queue this task is routed to.
  x-relationship:
    resource: Queue
    style: expand

# FK — deleted with the member it names
memberId:
  type: string
  format: uuid
  x-relationship:
    resource: ApplicationMember
    onDelete: cascade

# FK — cross-domain reference
applicationId:
  type: string
  format: uuid
  x-relationship:
    resource: Application
    domain: intake

# Operation — generated from a state machine action
post:
  operationId: submitApplication
  x-relationship:
    type: state-machine-action
    domain: intake
    resource: Application
    id: submit

# Operation — generated from a rules contract ruleset
post:
  operationId: evaluateInterviewFlags
  x-relationship:
    type: ruleset
    domain: intake
    id: interviewFlags

# Operation — generated from a compositions contract
get:
  operationId: getApplicationSummary
  x-relationship:
    type: composition
    domain: intake
    id: applicationSummary
```

**Fields:**

| Field | Required | Description |
|---|---|---|
| `type` | No | Kind of relationship. Defaults to `fk` when absent. Valid values: `fk`, `state-machine-action`, `ruleset`, `composition`, `external`. |
| `resource` | FK and `state-machine-action` | For FK: related schema name as defined in `components/schemas` (e.g., `Queue`, `Person`), required when `type` is `fk` or absent. For `state-machine-action`: the resource whose machine declares the action, since two machines in a domain can each have an action of the same name. |
| `domain` | FK: optional; generated operations: required; `external`: not allowed | The blueprint domain that owns the referenced artifact. For FK fields, omit for same-domain references. |
| `style` | FK only | Controls how the resolver transforms the FK field. **If omitted, the annotation is metadata only.** Supported values: `expand` inlines the related resource, named without the `Id` suffix, beside the FK field, which stays; `links-only` adds a `links` navigation object. `expand` applies only to forward references; back-references are silently downgraded to `links-only`. See the [overlay guide](../guides/overlay-guide.md#direction-aware-expand). |
| `fields` | FK only | Subset of fields to include when `style: expand`. Supports dot notation. Must be non-empty when specified. |
| `id` | Generated operations only | Identifier of the artifact within its domain contract. For `state-machine-action`: the action `id`. For `ruleset`: the ruleset name. For `composition`: the composition name. |

`links-only` style adds a `links` navigation object alongside the FK field without expanding it. `expand` style adds the related resource's schema beside the FK field, named without its `Id` suffix, as a `$ref` to the schema where it's declared (another document's by the relative path to it), so whatever reads the record, a state machine step among them, finds the id under the same name whatever the style. Omitting `style` leaves the field untouched — `x-relationship` is purely a metadata annotation in that case, used by tooling (field inventory, diagram generation) but not by the resolver.

---

## x-sortable

**File type:** `*-openapi.yaml` — list operation level (alongside `parameters`, `responses`).

Declares which fields a list endpoint allows in the `?sort=` query parameter, the default sort to apply when the client omits it, the tie-breaker for stable pagination, and an optional cap on the number of fields a client may include.

```yaml
# workflow-openapi.yaml
paths:
  /tasks:
    get:
      operationId: listTasks
      x-sortable:
        fields: [createdAt, priority, dueDate, status]   # required
        default: -priority,dueDate                        # optional
        tieBreaker: id                                    # optional, defaults to id
        maxFields: 3                                      # optional, adapter applies implicit ceiling if absent
      parameters:
        - $ref: "./components/parameters.yaml#/SortParam"
        - $ref: "./components/parameters.yaml#/LimitParam"
        - $ref: "./components/parameters.yaml#/OffsetParam"
```

**Fields:**

| Field | Required | Description |
|---|---|---|
| `fields` | Yes | Array of field names a client may include in `?sort=`. Dot-notation for nested fields (e.g., `name.lastName`). Every entry must reference a real property on the resource's response schema. |
| `default` | No | Sort expression applied when the client omits `?sort=`. Uses the same comma-separated, `-`-for-descending syntax as the query parameter. Every field referenced here must also appear in `fields`. If absent, no client-driven sort is applied when `?sort=` is omitted — only the tie-breaker. |
| `tieBreaker` | No | Single field name appended to every effective sort for stable pagination. Defaults to `id`. Explicit `null` disables it (not recommended). |
| `maxFields` | No | Hard cap on the number of fields a client may include in `?sort=`. If absent, adapters apply an implicit ceiling (5 in the reference implementation). |

**Field name lexical rule:** every entry in `fields`, `default`, and `tieBreaker` must match `^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`. This is a security boundary — adapters typically interpolate sort field names into SQL identifiers, GraphQL field paths, or other expression languages that don't parameterize identifiers. Validation enforces it, from `x-sortable`'s definition; adapters MUST re-validate at runtime as defense in depth.

**Sort order is an oracle:** fields whose ordering would leak information (SSN, dateOfBirth, internal risk scores, sensitive flags) MUST NOT appear in `x-sortable.fields` even if they're technically sortable. The pattern validator emits a warning when fields tagged `x-pii: true` or matching common sensitive name patterns appear in `x-sortable.fields`.

See `conventions/http.yaml` (`sorting`) for the full convention (syntax, error codes, null-value ordering) and `components/parameters.yaml#SortParam` for the shared query parameter component.

---

## x-status

**File type:** `*-openapi.yaml` — `info` level (entire API) or operation level (partial implementations).

Implementation or lifecycle status. Tooling uses this to generate status banners and filter documentation views. Add a matching description banner so the status is visible regardless of tooling support.

```yaml
# workflow-openapi.yaml
info:
  title: Workflow Service API
  x-status: alpha
  description: |
    > **Status: Alpha** — Breaking changes expected.
```

Valid values: `planned`, `alpha`, `beta`, `stable`, `deprecated`.

---

## x-unique-keys

**File type:** `*-openapi.yaml` — a resource's component schema, at its top level.

The fields that identify a resource's records, as a partial unique index does in a database. A record whose values in a key's `fields` equal an existing record's, when both match the key's `where`, is refused with `409`, naming the record it repeats. Each key is checked on its own. `where` is CEL, with the record as `item`, as a context binding's `where` is; with none, every record counts. A new record is checked as it would be stored, in its state machine's initial state.

```yaml
# suggestions-openapi.yaml
components:
  schemas:
    Suggestion:
      x-unique-keys:
        - fields: [call]
          where: item.kind == "operation" && item.status in ["proposed", "refused", "dismissed"]
        - fields: [subjectType, subjectId, path, category]
          where: item.kind == "informing" && has(item.category) && item.status in ["proposed", "refused", "dismissed"]
```

Values compare as written, except that text is trimmed, runs of spaces made one and case ignored; a date-time is the instant it names; and an object's keys may come in any order. A field holding an operation call (`OperationCall`) compares by what the call does: its operation, its path and query parameters in any order, and its body, but not headers or cookies. In a JSON Patch, the id of each record an `add` puts in compares by its order of appearance, so the same new record proposed again under a fresh id matches.

The name follows LinkML's `unique_keys`; `where` follows PostgreSQL's partial unique indexes.

---

## x-visibility

**Removed.** It said who could reach an API or operation, and nothing read it. Who may call one is its OpenAPI `security`. Validation warns where `x-visibility` remains.
