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
[Decision 1](../decisions/contract-metadata-0001-separate-policy-and-annotation-files.md) and
[Decision 3](../decisions/contract-metadata-0003-multiple-file-support.md).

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
| `dataClassification` | `string[]` | Data sensitivity classifications from the baseline vocabulary (e.g., `pii`, `fti`, `phi`). See [Decision 7](../decisions/contract-metadata-0007-dataclassification-vocabulary-and-inheritance.md). |
| `label` | `string` | What a person sees the element called: an action's button, a field, a value, a state or a registry entry, as transcription's annotations name them. An app reads them from its generated client's `Annotations`. |
| `description` | `string` | A sentence about the element for the person using an app, beside its label. The contracts' own descriptions are for developers. |
| `programs` | `string[] \| object` | Programs this field or operation is relevant to. Shorthand array form defaults all entries to `required`. Map form allows per-program strength: `required`, `preferred`, or `optional`. See [Decision 8](../decisions/contract-metadata-0008-programs-property-and-strength.md). |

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
[Decision 4](../decisions/contract-metadata-0004-annotation-endpoint-placement.md) for the placement rationale.

## Key design decisions

| # | Decision | Summary |
|---|----------|---------|
| 1 | [Separate policy and annotation files](../decisions/contract-metadata-0001-separate-policy-and-annotation-files.md) | Policies are standalone; annotations reference them by ID |
| 2 | [Annotation file sections](../decisions/contract-metadata-0002-annotation-file-sections.md) | Three sections map to artifact types: schema, operations, events |
| 3 | [Multiple file support](../decisions/contract-metadata-0003-multiple-file-support.md) | Both policy and annotation files support splitting for scale |
| 4 | [Annotation endpoint placement](../decisions/contract-metadata-0004-annotation-endpoint-placement.md) | Domain-scoped initially; platform-level is a future option |
| 5 | [Element path format](../decisions/contract-metadata-0005-element-path-format.md) | Dot-and-bracket notation borrowed from JSONPath; data-root-centric; explicit array brackets |
| 6 | [Citation URL](../decisions/contract-metadata-0006-citation-url.md) | Optional `citationUrl` alongside the display `citation` string |
| 7 | [dataClassification vocabulary](../decisions/contract-metadata-0007-dataclassification-vocabulary-and-inheritance.md) | Extensible baseline vocabulary; baseline values schema-enforced, states can extend |
| 8 | [programs property and strength](../decisions/contract-metadata-0008-programs-property-and-strength.md) | Renamed from `requiredForPrograms`; map form with per-program strength; shorthand defaults to `required` |
| 9 | [Annotation filtering is a client-side concern](../decisions/contract-metadata-0009-annotation-filtering-is-a-client-side-concern.md) | Consumers filter by annotation dimension using the TypeScript annotation export; no server-side annotation filter parameter. |

---

