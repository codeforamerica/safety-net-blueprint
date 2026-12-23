---
description: "Rules contracts provide a baseline authoring format states customize; adapter-layer evaluation remains available for states with existing rules engines"
status: accepted
---

# Eligibility rules engine scope

## Context and Problem Statement

Whether program eligibility rules — income thresholds, categorical eligibility criteria, household composition rules — are contracted as part of the baseline, left to the state adapter, or expressed as overlay-customizable rules contracts.

## Decision Drivers

- Program eligibility criteria are highly program-specific, state-variable, and subject to federal regulatory changes; a contracted ruleset the blueprint maintains would require constant updates as regulations change
- Unlike intake and workflow rules (which define event orchestration — task creation, verification checklist generation, state machine transitions), eligibility evaluation rules involve complex income calculations, household composition logic, and program-specific criteria that differ substantially across states and programs
- States use a wide variety of rules engines in their existing systems: IBM Cúram rules framework, Pega decision tables, Drools, Corticon, and custom implementations; mandating a specific evaluation engine would constrain adoption
- Rules contracts (see [Rules Contracts](../../../blueprint-core/docs/concepts/rules-contracts.md)) change what's possible here: they are state-authored and overlay-customizable — the blueprint provides a baseline structure that states extend, rather than maintaining program criteria itself. The compiled graph format is portable and engine-agnostic, so states on Corticon or Drools can replace the reference evaluator without abandoning the contract format.

## Considered Options

- **(A)** Blueprint maintains contracted eligibility rules — impractical; requires the blueprint to keep program criteria current for all programs and state configurations
- **(B)** Rules engine is fully adapter-layer — the blueprint defines inputs and outputs; states implement evaluation logic entirely in their adapter
- **(C)** ✓ Rules contracts as a baseline authoring format — the blueprint ships a baseline `eligibility-rules.yaml` that states customize via overlay; the compiled graph is evaluated by `blueprint-rules-engine` by default but is replaceable; states with existing rules engines can still implement evaluation at the adapter layer and ignore the rules contract artifacts

## Decision Outcome

Chosen option: C.

Option C gives states a structured, auditable starting point without requiring the blueprint to maintain program-specific logic. A state that already has Corticon or IBM Cúram can adopt the adapter-layer path (Option B); a state building from scratch has a ready-made rules contract to extend.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
