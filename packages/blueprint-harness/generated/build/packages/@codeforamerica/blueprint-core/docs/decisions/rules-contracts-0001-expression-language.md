---
description: "CEL over DMN/FEEL, JSON Logic, and proprietary rule languages"
status: accepted
---

# Expression language

## Context and Problem Statement

Which expression language facts use to compute derived values — the choice shapes authoring ergonomics, evaluation portability, and the range of operations (collection filtering, arithmetic, comparison) that rules can express.

## Decision Drivers

- Safety net eligibility rules make heavy use of collection operations — filtering household members by age, employment status, citizenship — that require a language with first-class list comprehensions.
- The evaluator must run on both the server and in the browser without a compilation step. Languages with only JVM or heavyweight runtimes are not viable.
- DMN/FEEL has strong tooling (Camunda, Trisotech) and is an OMG standard, but FEEL implementations vary significantly and none are lightweight enough for browser execution. States that author in DMN can convert to CEL; the conversion script is the integration point.
- JSON Logic is browser-friendly but lacks list comprehensions and would require significant extensions for collection-based eligibility rules.
- CEL (Common Expression Language) is an open standard with lightweight, browser-compatible implementations, is used by Google (Firebase, IAM) and the CNCF ecosystem, and natively supports the collection operations eligibility rules require.

## Considered Options

- **(A)** DMN/FEEL
- **(B)** ✓ CEL
- **(C)** JSON Logic
- **(D)** Proprietary/custom expression language

## Decision Outcome

Chosen option: B.

### Consequences

States that currently author rules in DMN or a vendor-specific format must produce a conversion script to CEL. The blueprint does not provide a conversion tool — the tool is the state's integration point.

## More Information

From [rules-contracts](../concepts/rules-contracts.md).
