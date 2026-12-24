---
description: "`if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions. Removes parallel condition syntaxes within the execution layer."
status: accepted
---

# Internal consistency

## Context and Problem Statement

How to eliminate parallel constructs that express the same concept in different syntax across the DSL — conditions, invocations, and event triggers.

As the DSL grew, parallel constructs accumulated:
- Procedure-level `when:` and step-level `when:` served the same conditional role at different scopes
- `switch:`/`cases:` was a separate dispatch construct at the procedure level
- `invoke:` and `call:` both invoked callable things but for different call targets (HTTP vs procedure)
- Guards used a field/operator/value format; procedure and step conditions used JSON Logic's object syntax — two different formats for the same concept of conditional evaluation
- `onTimer:` was a special-cased trigger type alongside event-based triggers

## Decision Drivers

- When two constructs express the same concept, an author must learn both and choose between them. Making `if` and `match` step types unifies all conditional logic at the step layer — the scope (procedure-level or step-level) does not require a different syntax.
- `call:` and `invoke:` are semantically identical: invoke a callable thing, pass arguments. The distinction between HTTP operations and procedures is an implementation detail that should not be visible at the call site.
- Guards in field/operator/value format evaluate the same objects as CEL conditions. The different format exists for historical reasons, not design reasons. Named CEL conditions are more expressive and consistent with the rest of the expression layer.
- `onCreate:`, `onUpdate:`, and `onTimer:` as special-cased trigger types are addressed by Decision 4.

## Considered Options

- **(A)** Keep parallel constructs for backward compatibility during transition
- **(B) ✓** Unify: `if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions

## Decision Outcome

Chosen option: B.

Unify (B). Concrete changes:
- `if` and `match`/`when` are step types. Procedure-level `when:` and `switch:`/`cases:` are removed; the equivalent is expressed as the first step(s) in the procedure's step list.
- Guards are named CEL conditions. The field/operator/value format is removed.
- `call:` is the single invocation step type. `invoke:` is removed; HTTP operations and procedures are both callable by name.

Removal of special-cased trigger types (`onCreate:`, `onUpdate:`, `onTimer:`) is a separate decision. See [Decision 4](behavioral-contract-dsl-0004-fully-event-driven-model.md).

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
