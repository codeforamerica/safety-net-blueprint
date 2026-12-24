---
description: "Policies are standalone; annotations reference them by ID"
status: accepted
---

# Separate policy and annotation files

## Context and Problem Statement

Whether policies (regulatory citations, program rules) should be defined
inline within annotation files or in separate standalone files, so that the same regulation can be
referenced from multiple elements across multiple domains without duplication.

## Decision Drivers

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

## Considered Options

- **(A)** Policies defined inline in annotation files alongside the element they annotate.
- **(B)** ✓ Policies defined in separate `platform-registry-policies*.yaml` files, referenced by
  stable ID from annotation files.

## Decision Outcome

Chosen option: B.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
