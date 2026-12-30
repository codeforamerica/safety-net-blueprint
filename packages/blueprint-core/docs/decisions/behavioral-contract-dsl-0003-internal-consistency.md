---
description: "`if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions. No parallel condition syntaxes within the execution layer."
status: accepted
---

# Internal consistency

## Context and Problem Statement

How to avoid parallel constructs that express the same concept in different syntax across the DSL — conditions, invocations, and event triggers.

A DSL of this scope invites parallel constructs:
- Procedure-level `when:` and step-level `when:`, serving the same conditional role at different scopes
- `switch:`/`cases:` as a separate dispatch construct at the procedure level
- `invoke:` and `call:`, both invoking callable things but for different call targets (HTTP vs procedure)
- Guards in a field/operator/value format, while procedure and step conditions use JSON Logic's object syntax — two different formats for the same concept of conditional evaluation
- `onTimer:` as a special-cased trigger type alongside event-based triggers

## Decision Drivers

- When two constructs express the same concept, an author must learn both and choose between them. Making `if` and `match` step types unifies all conditional logic at the step layer — the scope (procedure-level or step-level) does not require a different syntax.
- `call:` and `invoke:` are semantically identical: invoke a callable thing, pass arguments. The distinction between HTTP operations and procedures is an implementation detail that should not be visible at the call site.
- Guards in field/operator/value format evaluate the same objects as CEL conditions. No design reason calls for a different format. Named CEL conditions are more expressive and consistent with the rest of the expression layer.
- `onCreate:`, `onUpdate:`, and `onTimer:` as special-cased trigger types are addressed by Decision 4.

## Considered Options

- **(A)** Parallel constructs: procedure-level `when:` and `switch:`/`cases:`, `invoke:` beside `call:`, and field/operator/value guards beside conditions
- **(B) ✓** Unify: `if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions

## Decision Outcome

Chosen option: B.

Unify (B):
- `if` and `match`/`when` are step types. There is no procedure-level `when:` or `switch:`/`cases:`; the equivalent is expressed as the first step(s) in the procedure's step list.
- Guards are named CEL conditions. There is no field/operator/value format.
- `call:` is the single invocation step type. There is no `invoke:`; HTTP operations and procedures are both callable by name.

Whether to have special-cased trigger types (`onCreate:`, `onUpdate:`, `onTimer:`) is a separate decision. See [Decision 4](behavioral-contract-dsl-0004-fully-event-driven-model.md).

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
