---
description: "Policy citations and annotations: how contracts record why a field or rule exists."
---

# Contract Metadata

This document is the architecture reference for the contract metadata system in the Safety Net
Blueprint. It covers the policy registry, domain annotation files, TypeScript client integration,
runtime API endpoints, validation, and overlay extensibility. Vendor systems and standards
compared: FHIR (HL7 extensions and implementation guides), NIEM (National Information Exchange
Model), ServiceNow GRC (Compliance Management), IBM Cúram (Rules and Evidence framework),
Salesforce Public Sector Solutions (RegulatoryCode model), Collibra (data governance graph), and
Apache Atlas (data catalog classification model).

## Overview

Contract metadata is a cross-cutting system that attaches machine-readable information — regulatory
citations, data classifications, program-specific requirements — to specific elements in contract
artifacts (OpenAPI schemas, path operations, state machine actions, AsyncAPI events).

Without this system, a state adopting the blueprint has no machine-readable way to know which
fields are required by regulation vs. design choice, which data is sensitive, or which operations
have compliance implications. That information currently lives in prose documentation, inline
descriptions, and Explorer config files — none of which are queryable, versionable alongside the
contracts, or consumable by UX clients at runtime.

The system has two distinct layers:

- **Registry** — a platform-level store of standalone reference data with stable IDs, defined
  independently of any contract element. The baseline registry holds policies (regulatory citations
  and program rules), and is designed to accommodate additional reference data types — programs,
  document types, agencies — without structural change. A registry entry exists whether or not any
  element references it.
- **Annotations** — element-keyed metadata that attaches information to a specific contract
  element. An annotation can reference a registry entry by ID, carry a data classification, or
  include other metadata. Annotations belong to a domain.

A registry entry becomes relevant to a contract element when an annotation references it.

## Contract files

| File | Purpose |
|------|---------|
| `platform-registry-policies.yaml` | Baseline policy definitions, keyed by stable ID |
| `platform-registry-policies-{name}.yaml` | Additional policy files when the baseline grows large |
| `schemas/registry-schema.yaml` | JSON Schema that validates every registry file, policies among them |
| `{domain}-annotations.yaml` | Domain-specific annotations, keyed by element path |
| `{domain}-annotations-{name}.yaml` | Additional annotation files when a domain's file grows large |
| `schemas/annotations-schema.yaml` | JSON Schema that validates all annotation files |

Multiple policy files and multiple annotation files per domain are supported. The validator,
TypeScript generator, and mock server discover all matching files by glob pattern and merge them.
This allows splitting large files without changing how any tooling consumes them. See
[Decision 1](#decision-1-separate-policy-and-annotation-files) and
[Decision 3](#decision-3-multiple-file-support).

## Annotation file format

Each domain has one or more annotation files (`{domain}-annotations.yaml`). The file is organized
into three sections, each corresponding to a category of contract artifact. A field named for a
registry type cites entries of that registry: the domain's own, or another domain's that
`registryDomains` lists it under, as intake's cite platform's policies here:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/annotations-schema.yaml
domain: intake
registryDomains:
  platform: [policies]

schema:
  application.members[].personalInformation.ssn:
    dataClassification: [pii, fti]
    programs:
      snap: required
      medicaid: preferred
    policies: [snap-ssn-disclosure]

  application.submittedAt:
    programs: [snap]           # shorthand — defaults to required
    policies: [snap-processing-clock, medicaid-processing-clock]

operations:
  submit:
    policies: [snap-application-filing-date]

  applications.interview:
    programs: [snap]
    policies: [snap-interview-requirement]

events:
  intake.application.submitted:
    policies: [snap-application-filing-date, snap-electronic-verification]
```

### Sections

**`schema`** — Annotations for data model fields. Keys use JSON path notation from the data root
(e.g., `application.members[].personalInformation.ssn`). Annotate at any granularity — a
collection (`application.incomes[]`), a sub-object (`application.members[].citizenship`), or a
specific field (`application.members[].citizenship.citizenshipStatus`). A key can also name one
value of an enum field, by the field's path and the value (`transcriptEntry.speaker.staff`).

**`operations`** — Annotations for state machine actions and OpenAPI path operations. State machine
actions and OpenAPI path operations are two representations of the same behavioral concept — a
state machine action `submit` and its corresponding `POST /applications/{id}/submit` path operation
are the same thing. Keys are the action or operation identifier.

**`state-machine`** — Annotations for state machine states. Keys are the object and the state's id
(`transcript.recording`). A field whose values are a machine's states, through
`x-enum-source: states[].id`, takes its values' annotations from here.

**`registry`** — Annotations for registry entries. Keys are the registry type and the entry's id
(`transcription-services.aws-transcribe`). The registry is the domain's own, unless
`registryDomains` lists its type under another. A field whose values are a registry's entries,
through `x-enum-source`, takes its values' annotations from here, so a set that adds an entry
annotates it the same way.

**`events`** — Annotations for AsyncAPI event channels. Keys are the event type identifier.

### Annotation properties

Standard annotation properties at the baseline:

| Property | Type | Description |
|----------|------|-------------|
| `policies` | `string[]` | Policy IDs from the registry that apply to this element |
| `dataClassification` | `string[]` | Data sensitivity classifications from the baseline vocabulary (e.g., `pii`, `fti`, `phi`). See [Decision 7](#decision-7-dataclassification-vocabulary-and-inheritance). |
| `label` | `string` | What a person sees the element called: an action's button, a field, a value, a state or a registry entry, as transcription's annotations name them. An app reads them from its generated client's `Annotations`. |
| `description` | `string` | A sentence about the element for the person using an app, beside its label. The contracts' own descriptions are for developers. |
| `programs` | `string[] \| object` | Programs this field or operation is relevant to. Shorthand array form defaults all entries to `required`. Map form allows per-program strength: `required`, `preferred`, or `optional`. See [Decision 8](#decision-8-programs-property-and-strength). |

Annotation leaf objects use `additionalProperties: true` in the schema, so states can add
properties via overlay without schema changes and without failing `npm run validate`.

## Policy file format

Policy files (`platform-registry-policies.yaml`, `platform-registry-policies-{name}.yaml`) are
platform's `policies` registry: standalone regulatory and program rules keyed by stable ID:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml

domain: platform
type: policies

entries:
  snap-ssn-disclosure:
    citation: "7 CFR § 273.2(g)"
    citationUrl: "https://www.ecfr.gov/current/title-7/section-273.2"
    description: "Agency must accept any application on the date of first contact. The date received is the application filing date."
    programs: [snap]

  medicaid-processing-clock:
    citation: "42 CFR § 435.912"
    citationUrl: "https://www.ecfr.gov/current/title-42/section-435.912"
    description: "Medicaid determination must be made within 45 days of application (90 days for disability-based)."
    programs: [medicaid]

  snap-processing-clock:
    citation: "7 CFR § 273.2"
    citationUrl: "https://www.ecfr.gov/current/title-7/section-273.2"
    description: "SNAP determination must be made within 30 days of application."
    programs: [snap]
```

Policy IDs are stable across versions. Renaming a policy ID is a breaking change — add a new ID
and deprecate the old one rather than renaming.

The policies registry is platform's, and annotations in any domain cite it by listing it in
`registryDomains` (`platform: [policies]`). The `programs` field indicates which benefit programs the policy applies to; omit it if the policy
applies universally.

## Validation

Annotation and policy files are validated as part of `npm run validate`. Two validation levels apply:

**Schema validation (error)** — The file must conform to the JSON Schema defined in the
corresponding schema file. Structural errors (missing required fields, wrong types, malformed
values) fail the build.

**Cross-reference validation (warning)** — Every key in the `schema`, `operations`, and `events`
sections is checked against the corresponding contract artifact for the domain. A key that does not
match any element in the contract produces a warning, not an error. This is intentional: states
may annotate elements that exist only in their overlay, not in the baseline.

The cross-reference validator resolves keys as follows:

| Section | Resolves against |
|---------|-----------------|
| `schema` | OpenAPI component schema field paths in `{domain}-openapi.yaml`, and their enum values |
| `operations` | State machine action IDs in `{domain}-state-machine.yaml` and OpenAPI operationIds |
| `state-machine` | State ids of the set's state machines |
| `registry` | Entry ids of the set's registries |
| `events` | AsyncAPI channel addresses in the domain's AsyncAPI documents, including the generated `*-events-asyncapi.yaml` |

Policy ID references in `policies: [...]` are also validated — referencing a policy ID that does
not exist in any policy file produces a warning.

## Overlay extensibility

The build pipeline processes annotation and policy files alongside all other contract artifacts.
States extend baseline annotations and policies using the standard overlay mechanism — the same
JSONPath-based overlay actions used for OpenAPI specs.

A state adds a policy with a registry file of its own that declares the domain whose registry it
adds to — an overlay doesn't add one:

```yaml
# state-registry-policies.yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
domain: platform
type: policies

entries:
  state-county-residency:
    citation: "State Admin Code § 123.4"
    description: "County residency must be verified for all applicants."
    programs: [snap]
```

It changes baseline annotations with an overlay that names the context it changes with `x-domain`:

```yaml
x-domain: intake
actions:
  # Add a state-specific annotation to an existing element
  - target: $.schema['application.members[].countyCode']
    update:
      dataClassification: [pii]
      programs: [snap]

  # Reference a state-specific policy from a baseline element
  - target: $.schema['application.members[].countyCode'].policies
    update:
      - state-county-residency
```

States can add new annotation properties not in the baseline vocabulary without schema changes,
because the annotation leaf level uses `additionalProperties: true`.

## TypeScript client integration

Annotation files are compiled into the generated domain package at `npm run clients:typescript` and
accessible as `Annotations` on the domain namespace — no separate import required:

```typescript
// Element annotation lookup
intake.Annotations.schema['application.members[].personalInformation.ssn']
// → { dataClassification: ['pii', 'fti'], policies: ['snap-ssn-disclosure'] }
```

`Annotations` is a typed `as const` object — no runtime fetch required. Overlays are applied at
build time, so a state's generated client reflects their customized annotations. `Annotations`
mirrors the annotation file structure with `schema`, `operations`, and `events` sub-objects.

For policy lookups, use the platform API (see below) rather than a baked-in static export.

## Runtime API

The platform registry endpoints serve registry data — policies and any other registry type the
contracts declare — for UI clients, tooling, and any consumer that cannot bundle the static client
or needs fresh data after overlay changes. They come with the framework, in every contract set, and
read the registry files themselves, so a new registry type is served with nothing added:

```
GET /platform/registry                              the registries, by domain and type, with their entry counts
GET /platform/registry/{domain}/{type}              a registry's entries — /platform/registry/platform/policies
GET /platform/registry/{domain}/{type}/{entryId}    one entry
```

A registry is the list of the domain that owns it ([Registry entry](platform.md#registry-entry)).
Every file of a domain's type contributes, so a state adds entries with a file of its own that
declares that domain; an entry id two files define is an error. See the framework's `platform-registries-openapi.yaml` for the schema. An
entry has its `id`, its `description`, and whatever fields its type defines — for a policy,
`citation`, `citationUrl` and `programs`.

> **Future capability:** reverse-lookup — querying from the policy direction ("what elements
> reference this policy?") — can be added as an `expand=elements` parameter on the existing
> endpoint without breaking changes.

**Annotations** as a runtime endpoint are deferred. The TypeScript static export covers the
primary use case (domain implementations bundling their generated client). If a cross-domain
compliance dashboard use case emerges that needs a live annotation query, an
`/intake/annotations` endpoint (or platform-level equivalent) would be added at that time. See
[Decision 4](#decision-4-annotation-endpoint-placement) for the placement rationale.

## Key design decisions

| # | Decision | Summary |
|---|----------|---------|
| 1 | [Separate policy and annotation files](#decision-1-separate-policy-and-annotation-files) | Policies are standalone; annotations reference them by ID |
| 2 | [Annotation file sections](#decision-2-annotation-file-sections) | Three sections map to artifact types: schema, operations, events |
| 3 | [Multiple file support](#decision-3-multiple-file-support) | Both policy and annotation files support splitting for scale |
| 4 | [Annotation endpoint placement](#decision-4-annotation-endpoint-placement) | Domain-scoped initially; platform-level is a future option |
| 5 | [Element path format](#decision-5-element-path-format) | Dot-and-bracket notation borrowed from JSONPath; data-root-centric; explicit array brackets |
| 6 | [Citation URL](#decision-6-citation-url) | Optional `citationUrl` alongside the display `citation` string |
| 7 | [dataClassification vocabulary](#decision-7-dataclassification-vocabulary-and-inheritance) | Extensible baseline vocabulary; baseline values schema-enforced, states can extend |
| 8 | [programs property and strength](#decision-8-programs-property-and-strength) | Renamed from `requiredForPrograms`; map form with per-program strength; shorthand defaults to `required` |
| 9 | [Annotation filtering is a client-side concern](#decision-9-annotation-filtering-is-a-client-side-concern) | Consumers filter by annotation dimension using the TypeScript annotation export; no server-side annotation filter parameter. |

---

### Decision 1: Separate policy and annotation files

**Status:** Decided: B

**What's being decided:** Whether policies (regulatory citations, program rules) should be defined
inline within annotation files or in separate standalone files, so that the same regulation can be
referenced from multiple elements across multiple domains without duplication.

**Considerations:**
- ServiceNow GRC models regulatory content as a five-level hierarchy: Authority Document → Citation
  → Policy → Control Objective → Control. Each level has a stable sys_id that other records
  reference. This is the industry-standard pattern for compliance management: regulations are
  first-class objects, not text embedded in element records.
- Salesforce Public Sector Solutions uses `RegulatoryCode` and `RegulatoryAuthority` as standalone
  objects with stable Salesforce IDs. Compliance relationships are separate join records — the same
  regulation can be linked to many records without copying its text. This is the closest analogue to
  our `policies` → `annotations` separation.
- Collibra represents policies and rules as asset types in a knowledge graph. "Complies with"
  relations connect a Policy asset to a Column asset — the same policy object can be connected to
  many columns across many tables without duplication.
- IBM Cúram embeds policy logic inside Rule Sets and Rule Classes — there are no stable reference
  IDs for individual rules. Because rules are executable logic rather than standalone metadata
  objects, they cannot be queried by ID, referenced across domains, or surfaced directly to users
  as regulatory citations.
- A policy like "7 CFR § 273.2(g)" applies to multiple elements (the `submit` operation, the
  `submittedAt` field, the `application.submitted` event) and potentially across multiple domains.
  Defining it once and referencing it by ID avoids drift between copies and enables a registry API.

**Options:**
- **(A)** Policies defined inline in annotation files alongside the element they annotate.
- **(B)** ✓ Policies defined in separate `platform-registry-policies*.yaml` files, referenced by
  stable ID from annotation files.

---

### Decision 2: Annotation file sections

**Status:** Decided: schema / operations / events

**What's being decided:** How to organize annotations within a domain annotation file — whether to
use a flat map of all elements or separate sections by artifact type, so the validator knows which
contract artifact to resolve each key against.

**Considerations:**
- Field-level annotations cover data sensitivity and program requirements on individual fields, but
  regulatory compliance also applies to actions and events. The filing date requirement (7 CFR §
  273.2) governs when the `submit` operation occurs — that is a property of the operation, not of
  any individual field it touches. Similarly, an event like `intake.application.submitted` carries
  regulatory significance for downstream consumers that cannot be derived from its payload fields
  alone. Limiting annotations to the `schema` section would make operation-level and event-level
  compliance invisible to tooling.
- Apache Atlas distinguishes between entity types when attaching classifications: a classification
  can be attached to a Table, a Column, or a Process entity, each resolved against a different
  metadata store. This is the closest analogue to the blueprint's three artifact types — each
  section resolves against a different contract artifact file, enabling targeted validation.
- FHIR uses a flat extension model: every element in a resource can carry extensions identified by
  canonical URL. FHIR does not distinguish between field and operation extensions because FHIR
  resources are data structures, not API contracts. The blueprint's contracts span three distinct
  artifact types (OpenAPI schemas, state machines, AsyncAPI events), which require separate
  resolution logic — a flat map without sections would make the validator unable to determine which
  artifact to check a key against.
- NIEM separates element-level from message-level metadata at the schema layer — structurally
  similar to the `schema` vs. `operations` split.
- No vendor system groups state machine actions and API path operations as the same annotatable
  element. This is a blueprint-specific design choice that follows from how the blueprint works:
  state machines generate path operations, so `submit` as an action and `POST /applications/{id}/submit`
  as a path are the same behavioral event from a regulatory perspective. Annotating them separately
  would create duplicate annotations with identical content.

**Options:**
- **(A)** Flat map of all elements with type prefixes (`schema:ApplicationMember.ssn`).
- **(B)** ✓ Three top-level sections: `schema`, `operations`, `events`.

**Decision:** `operations` covers both state-machine-driven operations (keyed by action ID) and
non-state-machine path operations (keyed by operationId). State machine actions and their
generated path operations share a key because they represent the same behavioral event. This is a
blueprint-specific grouping with no direct vendor equivalent.

---

### Decision 3: Multiple file support

**Status:** Decided: glob discovery

**What's being decided:** Whether policy and annotation data must fit in a single file per type,
or whether multiple files can be merged at build time so large registries can be split by program
or topic without changing how tooling consumes them.

**Considerations:**
- ServiceNow GRC organizes Authority Documents by program (SNAP CFR, Medicaid CFR, HIPAA, etc.) as
  separate records — there is no single monolithic policy file. File-per-program organization is the
  standard pattern in compliance management.
- Collibra and Apache Atlas both use database-backed stores where policies and classification types
  are individual records rather than entries in a single file. The multi-file pattern mirrors this:
  each file is conceptually a batch of records, not a schema definition.
- A single `platform-registry-policies.yaml` becomes unwieldy as the baseline grows to cover all
  programs (SNAP, Medicaid, CHIP, TANF, WIC) with their CFR citations. File-per-program
  organization improves maintainability.
- The build pipeline already processes all YAML files in the contracts directory, so discovery
  by glob pattern requires no pipeline changes.

**Options:**
- **(A)** Single file per type; splitting requires a schema change.
- **(B)** ✓ Multiple files supported via glob discovery (`platform-registry-policies*.yaml`,
  `{domain}-annotations*.yaml`). Files are merged by the validator and TypeScript generator.

---

### Decision 4: Annotation endpoint placement

**Status:** Decided: B (initial assertion; subject to revision)

**What's being decided:** Whether the runtime annotation endpoint belongs at the domain level
(`/intake/annotations`) or at the platform level (`/platform/annotations?domain=intake`).

**Considerations:**
- Annotations always belong to a domain — `intake-annotations.yaml` annotates elements in intake
  contract artifacts. The domain-scoped URL is consistent with how other intake endpoints are
  namespaced and makes the ownership clear.
- A platform-level endpoint would be more consistent with the policy registry
  (`/platform/registry/platform/policies`) and would enable cross-domain annotation queries from a single
  endpoint. Collibra and Apache Atlas both expose lineage and classification data through a single
  platform-level API regardless of which domain or schema the asset belongs to — a pattern that
  supports compliance dashboards and cross-domain reporting.
- No cross-domain annotation use case has been identified yet. The domain-scoped placement is
  sufficient for known use cases (caseworker review UX, compliance reporting per domain).

**Options:**
- **(A)** Platform-level: `/platform/annotations?domain=intake`
- **(B)** ✓ Domain-scoped: `/intake/annotations` — consistent with domain ownership; simpler for
  the initial implementation.

**Deferred:** If a cross-domain use case emerges, revisit this placement. Moving from domain-scoped
to platform-level is a breaking change to the API surface.

---

### Decision 5: Element path format

**Status:** Decided: C

**What's being decided:** What format annotation keys use to identify a specific field in the
data model — so that `application.members[].personalInformation.ssn` unambiguously refers to the
SSN field within a household member record, in a format that is stable, standards-based, and
consistent with how other tooling in the system addresses fields.

**Considerations:**
- A dot-and-bracket path borrowed from JSONPath (RFC 9535) expresses a path from a root object
  (`application.members[].personalInformation.ssn`). It reads like the overlay `target`
  expressions used throughout the contract toolchain, but it is not RFC 9535: there is no
  leading `$`, and `[]` means "every item", where RFC 9535 writes `[*]`. Array segments are
  explicit, making the data structure self-evident in the key itself.
- FHIRPath uses schema-anchored dot notation (`ApplicationMember.ssn`) where the root is the
  schema name, not the data root. FHIR resources are self-contained, so anchoring to the schema
  name is natural there. In the blueprint, schemas are embedded in a larger application data model
  (`application.members[]` hosts `ApplicationMember`), so anchoring to the schema name loses the
  path context and creates ambiguity if the same schema is reused at multiple locations in the
  data model.
- OpenAPI JSONPath (`$.components.schemas.ApplicationMember.properties.ssn`) is unambiguous but
  verbose and couples the key to the OpenAPI document structure. If the file layout changes,
  annotation keys break.
- Type-prefixed strings (`schema:application.members[].personalInformation.ssn`) duplicate the
  section context already provided by the annotation file's `schema:` section.

**Array notation:** Array segments are explicitly marked with `[]`
(`application.members[].roles[]`). This makes the data structure self-evident and is consistent
with JSON path conventions.

**Options:**
- **(A)** OpenAPI JSONPath — precise but verbose and file-structure-coupled.
- **(B)** FHIRPath-style schema-anchored notation (`ApplicationMember.ssn`) — concise but
  schema-centric; loses path context when the same schema appears at multiple locations in the
  data model.
- **(C)** ✓ Dot-and-bracket notation borrowed from JSONPath (`application.members[].personalInformation.ssn`) —
  data-root-centric, explicit array brackets, close to overlay `target` expressions and
  consistent with data dictionary key conventions.
- **(D)** Type-prefixed string (`schema:application.members[].personalInformation.ssn`) —
  redundant given section context.

---

### Decision 6: Citation URL

**Status:** Decided: B

**What's being decided:** Whether a policy's `citation` field is a display string only, or whether
an optional machine-resolvable URL is also carried so that tooling can link directly to the
regulation text.

**Considerations:**
- FHIR uses canonical URIs as the primary identifier for everything; display text is secondary.
  Treating a citation as a display string only means tooling must parse the string to construct
  a URL, which is fragile.
- ServiceNow GRC stores both a display citation field and a source URL as separate first-class
  fields on Authority Document records. The URL is optional but recommended.
- The eCFR (Electronic Code of Federal Regulations) maintains stable, dereferenceable URLs for
  every CFR section (`https://www.ecfr.gov/current/title-7/section-273.2`), maintained by NARA/GPO.
- NIEM has no native citation model; citations are prose only.

**Options:**
- **(A)** Display string only (original approach) — simple; tooling must parse the string to link.
- **(B)** ✓ Add optional `citationUrl` alongside the `citation` display string — additive, zero
  breaking change, enables tooling to link directly to eCFR without parsing.
- **(C)** Replace `citation` with a structured object `{ display, url }` — cleaner structurally
  but requires nested YAML and breaks any consumer reading `policy.citation` as a string.

---

### Decision 7: dataClassification vocabulary and inheritance

**Status:** Decided: C / override model

**What's being decided:** Two related questions: (1) whether `dataClassification` values are open
strings, a closed enum, or a defined baseline vocabulary that is schema-enforced but extensible;
and (2) whether a classification on a parent schema object propagates to its sub-properties, and
how sub-property annotations interact with parent annotations.

**Scope boundary:** `dataClassification` describes what data intrinsically is — a fact about the
schema element defined by regulation (`fti` by IRC § 6103, `phi` by HIPAA 45 CFR § 164). It is
not an access control rule. Who is permitted to view or modify a classified field is a runtime
concern for the consuming system; the annotation provides the classification signal that drives
that decision.

**Considerations:**
- FHIR DS4P (Data Segmentation for Privacy) binds security labels to a controlled value set with
  binding strength. `extensible` strength means: use the defined vocabulary; only extend it if it
  does not cover your case. This is the established pattern for classification metadata in
  interoperability specifications.
- NIEM IC-ISM uses a closed enum (`U`, `C`, `S`, `TS`) defined by the Intelligence Community
  for national security contexts. No extensions allowed — the vocabulary is defined by the IC and
  not designed for extension by implementing agencies.
- Apache Atlas allows organizations to register custom Classification types freely, with
  propagation to child entities through lineage. No baseline vocabulary is enforced; propagation
  is lineage-based, not schema-structural.
- Collibra ships suggested classification types but does not enforce them.
- Fully open strings make typos and inconsistent casing invisible at build time (`PII` vs `pii`
  vs `personally-identifiable` all pass validation).
- Annotating every sub-property of a large schema object individually is verbose. Annotating
  `ApplicationMember` as `[pii]` once and having sub-properties inherit it is the natural model
  for objects where every field shares the parent's classification.

**Baseline vocabulary:** `pii`, `fti`, `phi`, `phi-behavioral`, `cjis`. States may add values via
overlay via overlay without schema changes.

**Vocabulary note:** The baseline vocabulary is benefits-program-specific, not the HL7 Healthcare
Privacy and Security Classification System used by FHIR (DS4P). FHIR's coded values (`ETH`, `HIV`,
`PSY`, confidentiality levels `N`/`R`/`V`, etc.) are healthcare-specific and do not cover the
classifications most relevant to benefits programs: `fti` (Federal Tax Information under IRC §
6103) and `cjis` (FBI Criminal Justice Information Services) have no FHIR equivalents. The
structural pattern — extensible binding against a defined vocabulary — is borrowed from FHIR; the
vocabulary itself is not.

**Inheritance and override:** A `dataClassification` on a parent path key (e.g.,
`application.members[]`) propagates to all sub-properties. A more specific key with its own
explicit `dataClassification` overrides the parent entirely — the field's annotation is the
complete, authoritative statement. There is no merging: if `application.members[]` is `[pii]` and
`application.members[].personalInformation.ssn` explicitly annotates `[pii, fti]`, the field is
`[pii, fti]`; the parent `[pii]` does not add to it. This is consistent with CSS cascade and the
overlay mechanism: the most specific annotation wins.

**Options:**
- **(A)** Fully open strings — no validation; inconsistencies invisible until runtime.
- **(B)** Closed enum — validates at build time; states cannot add values without baseline change.
- **(C)** ✓ FHIR-style extensible binding with override inheritance — baseline values are
  schema-enforced (caught at `npm run validate`); states extend via overlay; parent annotations
  propagate to sub-properties and are overridden (not merged) by explicit sub-property annotations.

---

### Decision 8: programs property and strength

**Status:** Decided: B

**What's being decided:** How to express which benefit programs a field or operation is relevant
to, and whether the strength of that relevance (regulatory mandate vs. recommendation vs. optional)
is part of the annotation.

**Considerations:**
- FHIR binding strength (`required`, `extensible`, `preferred`, `example`) provides four levels of
  enforcement for value set bindings. The pattern of separating "which programs" from "how required"
  mirrors FHIR's separation of binding target from binding strength.
- ServiceNow GRC control status (`mandatory`, `advisory`, `informational`) distinguishes regulatory
  mandates from recommendations — mandatory controls fail compliance checks while advisory controls
  generate warnings. A caseworker UX client needs the same distinction to know whether to mark a
  field as required.
- A property named only for which programs apply (`programs: [snap]`) leaves enforcement strength
  implicit. Making strength explicit separates two distinct concerns: which programs care about
  this field, and how strongly they require it — mirroring how FHIR separates binding target from
  binding strength, and how ServiceNow GRC separates mandatory from advisory controls.

**Shorthand form:** A flat array (`programs: [snap, medicaid]`) is equivalent to all entries at
`required` strength. The shorthand is for the common case; the map form is used when strengths differ.

**Baseline strength vocabulary:** `required` (regulatory mandate), `preferred` (strong baseline
recommendation), `optional` (relevant to the program but not required). Default when omitted is
`required`. States may add strength values via overlay without schema changes.

**Programs registry compatibility:** Program IDs in this property (`snap`, `medicaid`) will
reference entries in a future programs registry, following the same resolution pattern as policy
IDs referencing the policies registry. Adding the programs registry is additive — it does not
change annotation file structure. The cross-reference validator should be extended at that point
to validate program IDs against the registry, the same way it validates policy IDs today.

**Options:**
- **(A)** Flat array only: `programs: [snap]` — simple; no strength distinction; all entries
  implied as required.
- **(B)** ✓ `programs` as map with per-program strength; shorthand array defaults to `required`.
  Aligns with FHIR binding strength and ServiceNow mandatory/advisory distinction.

---

### Decision 9: Annotation filtering is a client-side concern

**Status:** Decided: B

**What's being decided:** Whether filtering by annotation dimension (e.g. showing only elements relevant to a given program) should be handled server-side via a query parameter, or by consumers using the annotation export.

**Considerations:**
- Annotation metadata is static — `programs: [snap, medicaid]` on a schema element never changes between requests or callers. A server-side filter on static metadata adds no efficiency over client-side filtering.
- The TypeScript annotation export gives consumers direct access to annotation data. Filtering on it is a local operation against data already in scope.
- Authorization-level data access (FTI, PHI) is governed by access control at the resource level — not annotation-based filtering in the API layer.

**Options:**
- **(A)** Server-side annotation filter parameter — query param resolved against the annotation file at request time
- **(B) ✓** Client-side filtering using the TypeScript annotation export — no server-side annotation filter parameter

**Decision:** B. Consumers filter using the TypeScript annotation export. Annotation metadata is static; server-side filtering adds no value and duplicates logic the client already has.
