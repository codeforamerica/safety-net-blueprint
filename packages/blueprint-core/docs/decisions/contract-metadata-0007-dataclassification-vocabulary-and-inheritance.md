---
description: "Extensible baseline vocabulary; baseline values schema-enforced, states can extend"
status: accepted
---

# dataClassification vocabulary and inheritance

## Context and Problem Statement

Two related questions: (1) whether `dataClassification` values are open
strings, a closed enum, or a defined baseline vocabulary that is schema-enforced but extensible;
and (2) whether a classification on a parent schema object propagates to its sub-properties, and
how sub-property annotations interact with parent annotations.

## Decision Drivers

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

## Considered Options

- **(A)** Fully open strings — no validation; inconsistencies invisible until runtime.
- **(B)** Closed enum — validates at build time; states cannot add values without baseline change.
- **(C)** ✓ FHIR-style extensible binding with override inheritance — baseline values are
  schema-enforced (caught at `npm run validate`); states extend via overlay; parent annotations
  propagate to sub-properties and are overridden (not merged) by explicit sub-property annotations.

## Decision Outcome

Chosen option: C / override model.

## More Information

**Scope boundary:** `dataClassification` describes what data intrinsically is — a fact about the
schema element defined by regulation (`fti` by IRC § 6103, `phi` by HIPAA 45 CFR § 164). It is
not an access control rule. Who is permitted to view or modify a classified field is a runtime
concern for the consuming system; the annotation provides the classification signal that drives
that decision.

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

From [contract-metadata](../concepts/contract-metadata.md).
