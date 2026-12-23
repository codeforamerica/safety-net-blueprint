---
description: "Every check runs in one pass over the loaded set, in blueprint-core's validate(); the lint rules are pattern checks."
status: accepted
---

# One validation pass

## Context and Problem Statement

Checking a contract set took separate tools, a JSON Schema validator, an OpenAPI linter and the blueprint's own checks, each reading and resolving the whole set again, and several checks need more than one contract at a time: a state machine's events against the event documents, an annotation against the schema it names. This record chooses where the checks run.

## Decision Drivers

- A check across contracts needs every contract loaded and its references resolved. A linter that reads one file at a time can't make it.
- Each tool reading the set again meant resolving `$ref`s again, in its own way, and reporting in its own format.
- The build and the release must validate too, before they write, so the checks have to be callable from code, not only as commands.

## Considered Options

- **(A)** Separate tools for syntax, lint and patterns, as in [Decision 2](contracts-pipeline-0002-three-validation-layers.md).
- **(B) ✓** One pass in `blueprint-core`'s `validate()`, over the loaded set. The linter's rules, that a POST that creates a record answers `201`, a DELETE `204`, and an `operationId` is camelCase, are pattern checks beside the rest.

## Decision Outcome

Chosen option: B. `blueprint-validate`, `blueprint-build` and `blueprint-release` all call `validate()`, which checks each contract against its schema, follows `$ref`s through the loaded set, and runs every check across contracts, with each finding in one format: its rule, its document and a JSON Pointer into it. This replaces [Decision 1](contracts-pipeline-0001-openapi-linter.md) and [Decision 2](contracts-pipeline-0002-three-validation-layers.md). Decision 2's distinction between kinds of check still holds; they run together.

### Consequences

A rule that a general OpenAPI linter has, and `validate()` doesn't, isn't checked. Add it as a package's validator; see [Contract Types](../../../blueprint-core/docs/guides/contract-types.md#checks-across-contracts). The rule that request and response bodies are JSON wasn't kept, since uploads, event streams, JSON Patch and downloads each need another media type.

## More Information

From [contracts-pipeline](../contracts-pipeline.md).
