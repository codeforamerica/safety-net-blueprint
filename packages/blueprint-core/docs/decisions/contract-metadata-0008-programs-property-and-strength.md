---
description: "`programs` names the programs an element matters to; map form with per-program strength; shorthand defaults to `required`"
status: superseded by contract-metadata-0012
---

# programs property and strength

## Context and Problem Statement

How to express which benefit programs a field or operation is relevant
to, and whether the strength of that relevance (regulatory mandate vs. recommendation vs. optional)
is part of the annotation.

## Decision Drivers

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

## Considered Options

- **(A)** Flat array only: `programs: [snap]` — simple; no strength distinction; all entries
  implied as required.
- **(B)** ✓ `programs` as map with per-program strength; shorthand array defaults to `required`.
  Aligns with FHIR binding strength and ServiceNow mandatory/advisory distinction.

## Decision Outcome

Chosen option: B.

## More Information

**Shorthand form:** A flat array (`programs: [snap, medicaid]`) is equivalent to all entries at
`required` strength. The shorthand is for the common case; the map form is used when strengths differ.

**Baseline strength vocabulary:** `required` (regulatory mandate), `preferred` (strong baseline
recommendation), `optional` (relevant to the program but not required). Default when omitted is
`required`. States may add strength values via overlay without schema changes.

**Programs registry compatibility:** Program IDs in this property (`snap`, `medicaid`) will
reference entries in a future programs registry, following the same resolution pattern as policy
IDs referencing the policies registry. Adding the programs registry is additive — it does not
change annotation file structure. The cross-reference validator should be extended at that point
to validate program IDs against the registry, the same way it validates policy IDs.

From [contract-metadata](../concepts/contract-metadata.md).
