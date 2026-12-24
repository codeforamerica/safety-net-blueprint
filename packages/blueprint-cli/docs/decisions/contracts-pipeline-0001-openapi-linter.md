---
description: "Redocly CLI over Spectral — Spectral has an unresolved Linux crash bug and is no longer actively maintained."
status: superseded by contracts-pipeline-0003
---

# OpenAPI linter

## Context and Problem Statement

Which tool to use for OpenAPI design rule enforcement (naming conventions, HTTP method rules, content type requirements), given that the previous tool had an unresolved platform-specific crash bug blocking CI on Linux.

The pipeline previously used Spectral (`@stoplight/spectral-cli`). A Spectral bug in its JSONPath dependency (nimma) causes a null-pointer crash when processing certain OpenAPI files on Linux — the standard GitHub Actions runner. The bug ([stoplightio/spectral#1981](https://github.com/stoplightio/spectral/issues/1981)) has been open since 2021 and is unresolved. Spectral's last release was April 2024.

## Decision Drivers

- Spectral's maintenance state makes the nimma bug unlikely to be fixed. Workarounds (disabling the `duplicated-entry-in-enum` rule per file) are fragile and do not address the root cause.
- Redocly CLI is purpose-built for OpenAPI and AsyncAPI linting (not a general JSON/YAML linter), actively maintained with frequent releases, and has first-class support for per-file rule overrides.
- Both tools support custom rules for project-specific conventions. Redocly's configurable rules use an assertion-based syntax that maps directly to the rule set previously defined in `.spectral.yaml`.

## Considered Options

- **(A)** Spectral — widely adopted in the OpenAPI community; custom rules via JSONPath expressions. Last release April 2024; nimma bug unresolved and blocking CI on Linux.
- **(B) ✓** Redocly CLI — purpose-built for OpenAPI, actively maintained, no known platform-specific bugs; configurable rules cover the same surface area.

## Decision Outcome

Chosen option: B. Replaced by [Decision 3](contracts-pipeline-0003-one-validation-pass.md): the linter's rules are pattern checks in `blueprint-core`'s validator.

## More Information

From [contracts-pipeline](../contracts-pipeline.md).
