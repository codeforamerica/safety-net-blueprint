---
description: "Change contracts that came from a package with an overlay applied on top, leaving the package's files untouched."
---

# Overlay customization

## Summary

A [contract set](../guides/contract-sets.md) that builds on a [package](../guides/contract-packages.md) changes what the package declares with a separate [overlay](../guides/overlay-guide.md) file, which the build applies on top of the package's untouched files. The package can then be upgraded underneath the set's changes, and each change sits in its own file, where it can be reviewed.

## Use when

- A set needs a package's contracts to differ: another enum value, a field it collects, its own terms, a different step in a state machine, a composition with another section.

## Don't use when

- Every set that uses the package needs the change.
  - `use_instead`: A change to the package itself.
- The difference is per environment, such as where a domain runs or which service answers it.
  - `use_instead`: The environment's own files, outside the contracts: the domain's address in its `.env` file (`${TICKETS_URL}` for a tickets domain; see [Set Where an API Runs](../guides/overlay-guide.md#set-where-an-api-runs)), and what answers each part in its [routing](routing.md) file.
- The set needs a domain the package doesn't have.
  - `use_instead`: The set's own contract files, beside the package's, following the same conventions.

## Rules

- Change what another file declares with an overlay, never by editing it, and above all never by editing a framework file ([change by overlay](../conventions/contract-files.md#change-by-overlay)).
- Write overlays in the OpenAPI Overlay format, targeting what they change with JSONPath. The same format changes OpenAPI documents, state machines, rules and compositions.
- Name what an overlay changes: its domain with `x-domain`, or one file with `extends`, the Overlay Specification's field. Use `extends` for a file no domain owns, such as the framework's shared schemas and components, or for one of a domain's documents when more than one has the path. An overlay that changes several is several overlays. See [naming what an overlay changes](../guides/overlay-guide.md#naming-what-an-overlay-changes).
- Make settings for the whole set, such as `relationships.style` and `events.source`, in the set's `blueprint.yaml`, not in an overlay: they change no document.
- Add a value to an enum by overlay; don't add a free-text field beside the enum.
- Target items in an array by what they hold, with a filter such as `[?(@.id == 'foo')]`, not by index, so an upgrade that adds items doesn't move the target.
- Check the built result with the same validation as the package; an overlay that breaks a reference or a schema fails there, not when the system runs.

## Example

A set adds a value to an enum in a package's tickets domain, renames a field to its own term, and sets relationships to expand in its `blueprint.yaml`. The build produces the set's contracts, and `blueprint-validate` checks them.

## Rationale

[Architecture Patterns: overlay-based customization](../concepts/architecture-patterns.md#5-overlay-based-customization)
