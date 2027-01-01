---
description: "Dot-and-bracket notation borrowed from JSONPath; data-root-centric; explicit array brackets"
status: accepted
---

# Element path format

## Context and Problem Statement

What format annotation keys use to identify a specific field in the
data model — so that `application.members[].personalInformation.ssn` unambiguously refers to the
SSN field within a household member record, in a format that is stable, standards-based, and
consistent with how other tooling in the system addresses fields.

## Decision Drivers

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

## Considered Options

- **(A)** OpenAPI JSONPath — precise but verbose and file-structure-coupled.
- **(B)** FHIRPath-style schema-anchored notation (`ApplicationMember.ssn`) — concise but
  schema-centric; loses path context when the same schema appears at multiple locations in the
  data model.
- **(C)** ✓ Dot-and-bracket notation borrowed from JSONPath (`application.members[].personalInformation.ssn`) —
  data-root-centric, explicit array brackets, close to overlay `target` expressions and
  consistent with data dictionary key conventions.
- **(D)** Type-prefixed string (`schema:application.members[].personalInformation.ssn`) —
  redundant given section context.

## Decision Outcome

Chosen option: C.

## More Information

**Array notation:** Array segments are explicitly marked with `[]`
(`application.members[].roles[]`). This makes the data structure self-evident and is consistent
with JSON path conventions.

From [contract-metadata](../concepts/contract-metadata.md).
