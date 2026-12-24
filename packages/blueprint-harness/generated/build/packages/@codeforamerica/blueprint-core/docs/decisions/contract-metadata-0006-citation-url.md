---
description: "Optional `citationUrl` alongside the display `citation` string"
status: accepted
---

# Citation URL

## Context and Problem Statement

Whether a policy's `citation` field is a display string only, or whether
an optional machine-resolvable URL is also carried so that tooling can link directly to the
regulation text.

## Decision Drivers

- FHIR uses canonical URIs as the primary identifier for everything; display text is secondary.
  Treating a citation as a display string only means tooling must parse the string to construct
  a URL, which is fragile.
- ServiceNow GRC stores both a display citation field and a source URL as separate first-class
  fields on Authority Document records. The URL is optional but recommended.
- The eCFR (Electronic Code of Federal Regulations) maintains stable, dereferenceable URLs for
  every CFR section (`https://www.ecfr.gov/current/title-7/section-273.2`), maintained by NARA/GPO.
- NIEM has no native citation model; citations are prose only.

## Considered Options

- **(A)** Display string only (original approach) — simple; tooling must parse the string to link.
- **(B)** ✓ Add optional `citationUrl` alongside the `citation` display string — additive, zero
  breaking change, enables tooling to link directly to eCFR without parsing.
- **(C)** Replace `citation` with a structured object `{ display, url }` — cleaner structurally
  but requires nested YAML and breaks any consumer reading `policy.citation` as a string.

## Decision Outcome

Chosen option: B.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
