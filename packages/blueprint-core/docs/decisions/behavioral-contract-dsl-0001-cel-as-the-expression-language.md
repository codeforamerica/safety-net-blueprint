---
description: "CEL replaces JSON Logic across the full behavioral contract surface. Supersedes Decision 26 in the Workflow Design Reference."
status: accepted
---

# CEL as the expression language

## Context and Problem Statement

Which expression language replaces JSON Logic across the full behavioral contract surface — guards, procedure conditions, step conditions, SLA conditions, and metric filters — now that the DSL spans multiple domains and includes procedure and step conditions that benefit from a more readable syntax.

JSON Logic was chosen in Decision 26 in the Workflow Design Reference for consistency across guards, SLA conditions, and metric filters. That decision did not evaluate CEL. As the blueprint grew to multiple domains and the state machine DSL expanded to include procedure and step conditions, the verbose object syntax of JSON Logic (`{"==": [{"var": "object.status"}, "submitted"]}`) became a readability and authoring concern — particularly for the human-readable condition strings that caseworkers and policy staff write when extending the DSL via overlay.

## Decision Drivers

- JSON Logic (~1.24M weekly npm downloads) is an open spec not tied to any library or runtime. But its nested object syntax is designed for machine generation, not human authoring. A simple equality check requires three nested keys.
- FEEL (OMG/DMN standard, used in Camunda/Zeebe and IBM ODM) has excellent date arithmetic (`duration("P30D")`) and is the language policy analysts use in Camunda decision tables. It is positioned as business-analyst-friendly. However, `=` not `==` for equality is a persistent footgun for anyone from a C-family background — every developer will write `==` first and get silent failures. The main implementations are Java-based with limited JavaScript support.
- JSONata (~1M weekly npm downloads, adopted by AWS Step Functions in November 2024) excels at JSON transformation and data reshaping. For boolean condition use cases, it offers no advantage: it also uses `=` not `==`, date arithmetic requires millisecond math (`$toMillis($now()) - $toMillis(submittedAt) <= 2592000000`), and the transformation power is irrelevant to the blueprint's condition-only use cases.
- CEL (Google standard, used in Kubernetes admission policies, Firebase security rules, OpenFGA, Envoy, and Kyverno) uses familiar `==` syntax, handles list membership (`"snap" in programs`), list size (`programs.size()`), and quantifiers (`programs.exists(p, p == "snap")`). A JavaScript implementation is available. It was not evaluated in Decision 26.

## Considered Options

- **(A)** Keep JSON Logic — consistent with prior decision, but verbose for human authoring; the original rationale (consistency across the contract surface) applies equally to any alternative adopted uniformly
- **(B)** FEEL — DMN standard, excellent date arithmetic, but `=`/`==` footgun and Java ecosystem dependency
- **(C)** JSONata — popular and AWS-backed, but same `=`/`==` footgun, poor date arithmetic, transformation power adds no value for condition use cases
- **(D) ✓** CEL — familiar developer syntax, widely used in cloud-native tooling, no footguns, YAML-native, not evaluated in the original decision

## Decision Outcome

Chosen option: D.

CEL (D). The original argument for JSON Logic — consistency across the contract surface — applies equally to any language adopted uniformly. Among the evaluated alternatives, CEL is the only one with familiar `==` syntax, no ecosystem lock-in, and a YAML-native string format readable without tooling. FEEL's date arithmetic is the strongest argument against CEL, but ISO 8601 duration strings cover the SLA use cases without FEEL's syntax, and the `=`/`==` footgun is too significant for a surface authored by developers.

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
