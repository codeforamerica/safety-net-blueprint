---
description: "Evaluator runs against incomplete data and traces missing inputs — not a failure mode, a design goal"
status: accepted
---

# Partial evaluation as the core model

## Context and Problem Statement

Whether the evaluator is designed around complete-input evaluation (run only when all inputs are available, return a result or error) or partial-input evaluation (run against whatever is known, report what is resolved and what is still needed).

## Decision Drivers

- Benefits determination is never a single moment of complete information. Applications arrive incomplete. Verifications are pending. Recertification interviews surface new circumstances mid-call. A complete-input model forces all callers to assemble full input before evaluating — encoding the assembly logic in adapters or frontend code, outside the contract.
- None of the mainstream open-source rules engines support partial evaluation. Drools defers evaluation until all required facts are present and will not run with missing inputs. json-rules-engine treats missing facts as falsey — rules that touch them silently fail, with no tracing of what's missing. GoRules rejects the call outright if required inputs are absent. NRules (Rete-based) fires rules only when all conditions are matched. FactGraph (IRS) is the only open-source prior art that supports missing-input tracing — it is also a dependency graph model built around incompleteness — but it is heavyweight, authored in XML and implemented in Scala. See [Rules Engine, Decision 1](../../../blueprint-rules-engine/docs/decisions/rules-engine-0001-new-evaluator-rather-than-adopting-factgraph-directly.md).
- Partial evaluation with missing-input tracing is what enables adaptive intake flows, progressive interview tools, and real-time eligibility screening without round-trips. These are among the highest-value use cases for benefits systems.

## Considered Options

- **(A)** Complete-input evaluation — fail if any required input is absent
- **(B)** ✓ Partial evaluation — run against incomplete data, return resolved facts plus the specific input paths needed to resolve pending ones

## Decision Outcome

Chosen option: B.

## More Information

From [rules-contracts](../concepts/rules-contracts.md).
