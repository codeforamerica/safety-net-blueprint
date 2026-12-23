---
description: "Every x- extension the blueprint uses: where it goes, what it holds and when to use it."
---

# OpenAPI Extensions

## Definitions

What each extension may hold is defined in JSON Schema, one definition per
extension, named for it, in the framework's defs/extensions.yaml
(https://contracts.codeforamerica.org/core/defs/extensions.yaml).
Validation checks every x- field a contract has against the definition of
that name, and reports one that doesn't match (extension-shape). An x-
field the file doesn't define, a package's own, isn't checked. Where an
extension may go, and what it must agree with in other contracts, a
definition can't say; validation checks those as each extension below
describes. Change the definition when you change an extension here.

### Not extensions

Settings for a whole contract set, such as events.source,
relationships.style, casing, pagination.style and search.style, aren't
extensions. Write them in the set's blueprint.yaml (packages/blueprint-core/docs/guides/contract-sets.md,
"Settings").

## x-data-classification

The x-data-classification OpenAPI extension marks schema fields that contain
sensitive or regulated data. Adapters use these annotations to identify which
fields require special handling — encryption, masking in logs, access control,
or regulatory safeguards. The blueprint defines the classification; the
specific safeguarding mechanism (encryption algorithm, key management, access
control policy) is a state infrastructure concern, not a blueprint contract concern.

### Values

- `pii`
  - `description`: Personally Identifiable Information — general catch-all for names, SSNs,
    dates of birth, addresses, and other data that directly identifies a person.
    Governed by the Privacy Act (5 U.S.C. § 552a) and state privacy laws.
- `fti`
  - `description`: Federal Tax Information — income, tax records, and other data received from
    IRS under 26 U.S.C. § 6103. Governed by IRS Publication 1075, which requires
    FIPS 140-validated encryption in transit and, in cloud environments, at rest.
- `phi`
  - `description`: Protected Health Information — health and medical data governed by HIPAA.
    Applies to Medicaid-related data and any health information received from
    CMS FDSH or other health data sources.

### Usage

Apply as an array on any schema property that contains regulated data.
A field may carry multiple classifications if it falls under more than one regime.

### Example

```yaml
properties:
  ssn:
    type: string
    x-data-classification: [pii, fti]
  adjustedGrossIncome:
    type: number
    x-data-classification: [fti]
  immigrationStatus:
    type: string
    x-data-classification: [pii]
  medicareEnrollmentStatus:
    type: string
    x-data-classification: [phi]
```

## Extensions

State machine, rules, metrics, and SLA type YAML files are collectively called
"behavioral artifacts". They follow these conventions:

The `location` given for each extension below is enforced, not advisory.
A specification extension is legal anywhere in OpenAPI, so one written in the
wrong place parses cleanly and is then silently ignored — `x-status:
deprecated` at the document root leaves the API live everywhere. `validate`
reports that as an error (rule: extension-misplaced).

The enforced list lives in EXTENSION_LOCATIONS in blueprint-core
(src/extensions.js) rather than being read from this file, which is not part
of the published package. Change it there when adding an extension here.
Extensions absent from that list are never flagged, so states remain free to
define their own.

### x-actors

Names who takes part in an Arazzo scenario, and who acts in each step.
Arazzo allows x- extensions but has no field for this, so the name and
shape are ours. It is optional. When a scenario uses it, list every actor once under info, with an id, the name
the scenario's text uses for them, and a one-sentence description. On a
step, list the ids of the actors involved in the order they act, starting
with the one who starts the step (a caseworker who clicks record, then
the software that sends the request). Leave it off a step that only checks what happened. Use exactly
the listed name for an actor everywhere in the scenario's text, never a
second name for the same actor. A scenario is not an actor. The demo
page shows each step's actors as colored badges joined by arrows above
its title, with the description on hover.

- `location`: Arazzo info (the list of actors) and Arazzo step (the ids of a step's actors)
- `type`: array

#### Fields

- `id`: (info form) The id steps use to name this actor.
- `name`: (info form) The name the badge shows and the text uses.
- `description`: (info form) Who this actor is, shown on hover.

#### Example

```yaml
info:
  title: Interview suggestions
  x-actors:
    - id: caseworker
      name: The caseworker
      description: Interviews Rosa, and accepts or dismisses suggestions.
    - id: server
      name: The server
      description: Runs the contracts.
workflows:
  - workflowId: beforeInterview
    steps:
      - stepId: scheduleInterview
        x-actors: [caseworker, server]
```

### x-api

Names an API of its own within the document's domain, for a part of the
domain deployed apart from the rest. Leave it off a document that
belongs to its domain's own API, as nearly every document does. Use it
when a part of a domain runs somewhere else: transcription's sessions
run in the page, where the microphone is, apart from the transcripts
they fill, so the sessions' documents, and their adapter's, declare
x-api: sessions. An API declared this way gets its own events document
(transcription-sessions-events-asyncapi.yaml) and receive operations
(transcriptionSessionsReceives…), and routing names it with its domain
(domain: transcription, api: sessions). Its operations are still in its
domain's client and on its domain's API reference page. Its adapter's
address is named for both: ${TRANSCRIPTION_SESSIONS_ADAPTER_URL}. Name
it in lower case with dashes, unique within its domain; validation
refuses any other (invalid-api-name).

- `location`: info level, in OpenAPI and AsyncAPI documents
- `type`: string

#### Example

```yaml
info:
  title: Transcription sessions
  x-domain: transcription
  x-api: sessions
```

### x-branch

Says whether an Arazzo workflow is part of a scenario's main path or one
of its other situations. Arazzo allows x- extensions but has no field for
this, so the name and values are ours. Use main on each workflow of the
main path — start, the normal use, stop — and other on each workflow for
another situation, such as a rejection, a pause or a dropped connection.
Leave it off a workflow that other workflows only run as a step. The
Explorer's Scenarios page lists a scenario's workflows under these two branches, walks
the main path first, and runs main or other on its own; the harness's
scenario tests run every workflow that has one.

- `location`: Arazzo workflow
- `type`: string
- `values`:
  - main
  - other

#### Example

```yaml
workflows:
  - workflowId: startAndConnect
    x-branch: main
  - workflowId: connectionDrops
    x-branch: other
    steps:
      - stepId: connected
        workflowId: startAndConnect
```

### x-derived

Declares a CEL expression the mock server evaluates when it returns a
record, to fill in the field. The expression reads the record as
object, as a guard does, and is evaluated once per record; it can't
read the other records of a list. Any CEL works, evaluated by a
spec-compliant implementation (@bufbuild/cel), such as
object.programsAppliedFor.size() or has(object.middleName) ?
object.middleName : "". An expression that doesn't evaluate, such as
one reading a field the record doesn't have, leaves the field out of
the response, and the mock logs why. The mock fills the field on every
response: get, list, create and update. Don't also write readOnly:
true; a field with x-derived is read-only.

- `location`: schema property level (on a computed field)
- `type`: string

#### Example

```yaml
userId:
  type: string
  format: uuid
  x-derived: "object.id"
  description: Alias for id, used in JWT claims context.
```

### x-domain

The business domain this API belongs to. Required on every OpenAPI and
AsyncAPI document. Never infer a domain from a document's folder or file
name. Other documents that belong to a domain, such as state machines,
rules, compositions, annotations, registries, config and mock data,
declare it as a top-level domain; shared building blocks, such as
common schemas, components and state machine libraries, declare none.
A contract set's domains are the ones its OpenAPI, AsyncAPI and rules
documents declare; there is no separate list, and a document naming a
domain none of them declare fails validation. A domain's documents are
its own API, whatever their files are named: intake's OpenAPI document
and its rules document are both intake's API. The domain has one
address (${INTAKE_URL}), one client and one API reference page with all
of its APIs, and routing names its own API by the domain. Declare
x-api for another API within it. On an overlay, at its top level,
x-domain names the context the overlay changes: each action applies to
the one document of that context where its path exists
(packages/blueprint-core/docs/guides/overlay-guide.md, "Naming what an overlay changes").

- `location`: info level (entire API) or operation level (multi-domain specs); on an
  overlay, at its top level, to name the context the overlay changes
- `type`: string
- `required`: true

#### Example

```yaml
info:
  title: Workflow Service API
  x-domain: workflow

# On an overlay
overlay: 1.0.0
info:
  title: A state's county field
  version: 1.0.0
x-domain: intake
actions:
  - target: $.components.schemas.ApplicationWritable.properties
    update:
      countyCode: { type: string, maxLength: 10 }
```

### x-events

Removed. It declared an API's events beside AsyncAPI, and nothing read
it. The events an API sends are generated into an AsyncAPI document
beside it, from its resources and each attached state machine's emits:
(see events.md). Validation warns where x-events remains.

- `location`: none

### x-environments

Removed. It kept a node only in the environments it listed. What
differs in one environment is released for it: a value as a ${VAR} its
env file fills in, and how callers sign in in its overlay
(packages/blueprint-core/docs/concepts/build-and-release.md, "Release"). Validation warns
where x-environments remains, and the node is kept in every environment.

- `location`: none

### x-visibility

Removed. It said who could reach an API or operation, and nothing read
it. Who may call one is its OpenAPI security. Validation warns where
x-visibility remains.

- `location`: none

### x-enum-source

Declares that a string field's valid enum values are derived from another
contract artifact rather than being hardcoded in the OpenAPI spec. Supports
a string form (path expression, e.g. states[].id or slaTypes[].id), an
object form with an optional machine: property to scope to a specific state
machine when a state machine file defines multiple machines, a registry form
(registry: \<type>) whose values are the entry ids of the field's own
domain's registry of that type, from every file of it, sorted, and the
named source domains — the
domains the set's OpenAPI, AsyncAPI and rules documents declare, sorted. The build
pipeline writes the values as the field's enum and keeps the annotation beside
them, keeping the OpenAPI spec in sync with behavioral contracts without
duplication. Use it instead of an enum list for values another contract
defines: a state renamed or added by overlay leaves a written enum stale,
and the mismatch only shows at runtime (packages/blueprint-core/docs/guides/overlay-guide.md,
"Cross-Artifact Impact of Field Renames"). States and SLA types come from
the annotated document's own domain, since a machine's name is unique only
within its domain; a domain with none of its own gets no enum and a
warning. In a schema that belongs to no domain, leave the field open, and
list the values in each domain that uses it, as an allOf beside the $ref
(see the slaInfo example). Registries and domains come from the whole set;
a registry's values may come from several files, such as a package's and
the set's, so they're written nowhere as one list. A contract set adds a
value with a registry file of its own; don't edit the framework's file.

- `location`: schema property level (on string fields whose valid values come from another artifact), or on a named string schema such as $defs.Domain
- `type`: string | object

#### Fields

- `source`: (object form only) Collection expression — states[].id or slaTypes[].id.
- `machine`: (object form only, optional) The object name of the machine to scope to
  (matches machines[].object in a state machine of the document's own
  domain). When omitted, the states of every machine in that domain are
  pooled.

#### Example

```yaml
# String form — single-machine state files or SLA types
status:
  type: string
  x-enum-source: states[].id
  description: Current lifecycle state.

# A schema of no domain, narrowed in a domain that uses it: the
# framework's SlaInfo, to this domain's own SLA types
slaInfo:
  type: array
  items:
    allOf:
      - $ref: "https://contracts.codeforamerica.org/core/components/sla.yaml#/SlaInfo"
      - properties:
          slaTypeCode:
            x-enum-source: slaTypes[].id

# Object form — multi-machine state files, scoped to a specific machine
status:
  type: string
  x-enum-source:
    source: states[].id
    machine: Application
  description: Current lifecycle status.

# Registry form — the entry ids of this domain's registry of a type
provider:
  type: string
  x-enum-source:
    registry: transcription-services

# Named source — the domains the set defines
Domain:
  type: string
  x-enum-source: domains
```

### x-internal

Marks an API that an Arazzo scenario uses only along the way, such as
one that sets up data or reads the event log, rather than one the
scenario shows how to use. The name and meaning follow the x-internal
that Redocly, Stoplight and Zuplo use to leave something out of
documentation; using it on a scenario's source is ours. Use true on
each such source, and leave it off the APIs the scenario is about. The
Explorer links a scenario from the reference page of each API it lists
without x-internal, under "See it work". A walkthrough of the
framework's features, which isn't about any one API, marks all of its
sources. It is a documentation marker, not access control: what may be
called is the API's security.

- `location`: Arazzo source description
- `type`: boolean

#### Example

```yaml
sourceDescriptions:
  - name: suggestions
    url: https://contracts.codeforamerica.org/decision-support/decision-support-suggestions-openapi.yaml
    type: openapi
  - name: intake
    url: ../domains/intake/intake-openapi.yaml
    type: openapi
    x-internal: true
```

### x-relationship

Declares a relationship between a spec element and another contract artifact.
Used in two contexts: on UUID foreign-key fields (type: fk, the default) to
identify the related resource; and on generated operations (type: state-machine-action,
ruleset, or composition) to record which contract artifact produced the endpoint;
and on an operation something outside the contracts answers (type: external),
such as a state's adapter's, which servers built from the contracts answer only
with a stub or by routing it, and otherwise with 501. At an OpenAPI or AsyncAPI document's root, type:
external makes the whole API answered outside the contracts: an adapter.
Every operation is external, and core's
doc.adapter is true. Name an adapter's OpenAPI document
DOMAIN-adapter-openapi.yaml; validation warns when the name and the mark
disagree. blueprint-build --domain or --capability writes type: external
on every operation of an API kept only because a chosen API calls it, so
its contract is there and its behavior isn't.
A generated operation records its source so the Explorer and other tools
can link the two both ways. Servers serve it from that source, never from
the operation: the mock serves a transition from its state machine, a
ruleset from its rules document and a composition from its compositions
document, so each route has one source.
The type field controls which other fields are required and how tooling interprets
the annotation. Omitting type is equivalent to type: fk for backward compatibility.
Every writable field named …Id that holds a uuid must declare it; validation
fails with id-without-relationship otherwise. Fields that are readOnly or
x-derived are exempt, and a uuid naming something outside the contract set
declares resource: External.

- `location`: Schema property level (FK fields); operation level (generated endpoints injected
  by the build pipeline, or one external operation); or the document root, with
  type external only, for an adapter.
- `type`: object

#### Fields

- `type`: Optional. Identifies the kind of relationship. Defaults to fk when absent.
  Valid values: fk (foreign-key field pointing to a resource schema),
  state-machine-action (operation generated from a state machine action),
  ruleset (operation generated from a rules contract ruleset),
  composition (operation generated from a compositions contract),
  external (answered outside the contracts, with no other field: give it at
  the root of an adapter's document, named \<domain>-adapter-openapi.yaml, and
  on a single operation of an otherwise ordinary API; the build gives it to each
  operation of an API kept only because a chosen one calls it).
- `resource`: For fk: name of the related schema (PascalCase, e.g., Queue). Required
  when type is fk or absent. For state-machine-action: the resource whose
  machine declares the action (e.g., Application), since two machines in
  a domain can each have an action of the same name.
- `domain`: Optional for fk; not allowed for external; required for all other types. The blueprint domain that
  owns the referenced artifact (e.g., intake, workflow). For FK fields, omit
  for same-domain references. Values must be a valid Domain enum value.
- `style`: FK only. Controls how the resolver transforms the FK field. "expand" inlines
  the related resource beside the FK, which stays, named without its Id
  suffix, as a $ref to the schema where it's declared (another document's
  by the relative path to it), so whatever reads the record, a state
  machine step among them, finds the id under the same name whatever the
  style. expand applies only to forward references; a back-reference is
  downgraded to links-only (packages/blueprint-core/docs/guides/overlay-guide.md, "Direction-aware
  expand"). "links-only" adds a links
  navigation object beside the field without expanding it. Omitting
  style leaves the field untouched — x-relationship is metadata only,
  used by tools such as the field inventory and diagrams, not by the
  resolver.
  A Polymorphic reference takes only "links-only", written on the field
  itself; the set's style doesn't reach it. Its link goes to the record its
  type field names, record by record, and is left out when that type maps
  to External. Don't expand one: its record's shape changes with its type,
  so no one schema describes it.
- `fields`: FK only, with style expand. The subset of the related resource's fields
  to include, with dots for nested fields. Leave it out for all of them;
  when given, it isn't empty.
- `discriminator`: Polymorphic only (resource: Polymorphic), and required there. Name the
  field beside the id that says its type in propertyName, as OpenAPI's
  discriminator does; make that field an enum. Each value names a
  resource in this domain in snake_case (application_member →
  ApplicationMember). Write mapping for a value that doesn't, naming the
  resource as an FK does (member: { resource: ApplicationMember }), with
  domain for one in another domain (case: { resource: Case,
  domain: case-management }), or map it to External for something outside the
  contracts. A framework field leaves the enum to the contract set, which
  adds it, and the mapping for each value from another domain, by overlay.
- `onDelete`: FK only. What deleting the named record does to this one, as OData's
  OnDelete. Write cascade when this record can't outlive the one it names,
  such as a member's income or an application's members: deleting the
  named record deletes this one too, and the records a cascade reaches
  from it. Leave it out to refuse that delete
  with 409 while this record names it (OData's None). cascade is the only
  value; External references take none. A record with several FK fields
  declares each separately: an income deleted with its member is also
  deleted with its application, because its applicationId and its
  memberId each say cascade.
- `id`: Non-FK only. The identifier of the artifact within its domain contract.
  For state-machine-action: the action id. For ruleset: the ruleset name.
  For composition: the composition name.

#### Example

```yaml
# FK — same-domain reference (type omitted, defaults to fk)
queueId:
  type: string
  format: uuid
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

# Polymorphic — the type field beside the id names the resource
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

# FK — cross-domain reference
applicationId:
  type: string
  format: uuid
  x-relationship:
    resource: Application
    domain: intake

# Document root — an adapter: every operation is answered outside the contracts
openapi: 3.1.0
x-relationship:
  type: external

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

### x-sortable

Declares the sort behavior of a list operation — which fields a client
may include in ?sort=, the default sort when ?sort= is omitted, the
tie-breaker appended for stable pagination, and an optional cap on the
number of fields a client may send. Operations referencing the
SortParam component MUST declare x-sortable; operations without
x-sortable reject any ?sort= query parameter with 400 INVALID_SORT_FIELD.
See the sorting section of http.md for the runtime convention and
the field-name lexical rule. Never list a field whose order would leak
information, such as an SSN, a date of birth, an internal risk score or
a sensitive flag, even when it's sortable: paging through a sort can
reveal its values without the field being shown.

- `location`: list operation level (peer to parameters and responses)
- `type`: object

#### Fields

- `fields`: Required. Array of field names a client may include in ?sort=.
  Dot-notation for nested fields (e.g., name.lastName). Every entry
  must reference a real property on the resource's response schema.
- `default`: Optional. Comma-separated sort applied when the client omits ?sort=.
  Same syntax as the query parameter. Every field referenced here must
  appear in `fields`. If absent, no client-driven sort is applied when
  ?sort= is omitted — only the tie-breaker.
- `tieBreaker`: Optional, defaults to "id". Single field name appended to every
  effective sort to guarantee deterministic ordering for stable
  pagination. Explicit null disables it (rare — not recommended).
- `maxFields`: Optional. Hard cap on the number of fields a client may include in
  ?sort=. If absent, adapters apply an implicit ceiling (5 in the
  reference implementation).

#### Example

```yaml
paths:
  /tasks:
    get:
      operationId: listTasks
      x-sortable:
        fields: [createdAt, priority, dueDate, status]
        default: -priority,dueDate
        tieBreaker: id
        maxFields: 3
      parameters:
        - $ref: "./components/parameters.yaml#/SortParam"
```

### x-unique-keys

Declare x-unique-keys on a resource's schema when the same record must
not be made twice, such as a suggestion proposed again while the first
is open. List each key's fields; add a CEL where, with the record as
item, when only some records count, as a partial unique index does. The
mock refuses a repeat with 409, naming the record it repeats. Each key is
checked on its own, and a new record is checked as it would be stored,
in its state machine's initial state. Values compare as written, except
that text is trimmed, runs of spaces made one and case ignored; a
date-time is the instant it names; and an object's keys may come in any
order. The name follows LinkML's unique_keys; where follows
PostgreSQL's partial unique indexes.

- `location`: a component schema's top level (the resource's schema)
- `type`: array

#### Fields

- `fields`: Required. The fields whose values, together, identify a record. Dots
  for nested fields. A field holding an operation call (OperationCall)
  compares by what the call does: its operation, its path and query
  parameters in any order, and its body, but not headers or cookies. In
  a JSON Patch, the id of each record an add puts in compares by its
  order of appearance, so the same new record proposed again under a
  fresh id matches.
- `where`: Optional. A CEL condition with the record as item. Only records it's
  true for, new and existing, count. Write it with item. and has(), as a
  context binding's where is written.

#### Example

```yaml
components:
  schemas:
    Suggestion:
      x-unique-keys:
        - fields: [call]
          where: item.kind == "operation" && item.status in ["proposed", "refused", "dismissed"]
```

### x-status

Implementation or lifecycle status of the API or a specific operation.
Applied at info level for the entire API, or at operation level for
partial implementations. Tooling uses this to generate status banners
and filter documentation views. Add a matching banner to the
description, so the status shows whatever tool reads it.

- `location`: info level or operation level
- `type`: string
- `values`:
  - planned — Designed but not implemented
  - alpha — Early implementation, breaking changes expected
  - beta — Feature complete, stabilizing
  - stable — Production ready, follows semver
  - deprecated — Still functional but being phased out

#### Example

```yaml
info:
  title: Workflow Service API
  x-status: alpha
  description: |
    > **Status: Alpha** — Breaking changes expected.
```
