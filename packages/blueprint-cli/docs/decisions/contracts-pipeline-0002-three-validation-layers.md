---
description: "Syntax, lint, and pattern checks use separate tools because each requires different resolution context and analysis scope."
status: accepted
---

# Three validation layers

## Context and Problem Statement

Whether to consolidate all contract checks into a single linting tool (with custom rules for everything) or keep separate layers for syntax, lint, and pattern validation.

## Decision Drivers

- Syntax validation (AJV) requires fully dereferenced schemas to check that example values match their declared types. Running it before linting means lint rules operate on structurally valid specs.
- Pattern validation checks cross-file invariants — for example, that every list endpoint has a matching `$ref` to the shared pagination component, or that every state machine event reference resolves to a declared AsyncAPI channel. Implementing this as linter rules would require a plugin with full multi-file spec access, adding maintenance cost for checks that are already well-expressed as Node.js scripts.
- Separating the layers means each can be updated or replaced independently. The linter migration (Spectral → Redocly, see [Decision 1](contracts-pipeline-0001-openapi-linter.md)) had no effect on syntax or pattern validation.

## Considered Options

- **(A)** ✓ Three layers — syntax (AJV), lint (Redocly), patterns (custom scripts). Each tool covers what it does best; no single tool is responsible for everything.
- **(B)** Single tool — one linter with all checks as plugins. Simpler command surface but mixes concerns and couples all checks to the linter's plugin model.

## Decision Outcome

Chosen option: A — superseded in practice. The three kinds of check remain, and the reasoning below still describes why they are distinct, but they run together in one pass over the loaded set rather than as three tools..

## More Information

From [contracts-pipeline](../contracts-pipeline.md).
