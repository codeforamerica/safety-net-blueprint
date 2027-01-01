---
description: "The framework defines no programs property; a package that needs one adds it as an open annotation property, and the safety net's is a list of program ids"
status: accepted
---

# `programs` is not a framework property

## Context and Problem Statement

How an annotation says which programs an element matters to, and how
strongly. [Decision 8](contract-metadata-0008-programs-property-and-strength.md)
made `programs` a framework property, a list of program ids or a map from
each id to a strength, `required`, `preferred` or `optional`, and the
annotations schema defined it. The question is whether the framework should
define it at all.

## Decision Drivers

- Benefit programs belong to the safety net's contracts. A framework used for
  any system, such as a ticket desk, has no programs to name.
- Annotation properties are open: a package adds its own without changing the
  schema, so a property the framework doesn't need can still be written.
- Nothing reads a strength. The Explorer's data dictionaries show which
  programs an element is listed for, and no more.

## Considered Options

- **(A)** A framework property with a list or a map form and a strength
  vocabulary, as Decision 8 chose.
- **(B) ✓** No framework property. A package that needs one adds it, in the
  form it needs.

## Decision Outcome

Chosen option: B. The annotations schema defines `policies` and
`dataClassification`, and leaves every other property open. The safety net's
annotations write `programs` as a list of program ids, such as
`programs: [snap, medicaid]`, and the Explorer's data dictionaries show each
as a badge. This replaces
[Decision 8](contract-metadata-0008-programs-property-and-strength.md).

### Consequences

Validation doesn't check a `programs` value or its ids, and there's no way to
say that a program only recommends a field. A package that needs strength adds
it to its own property, and its clients read it.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
