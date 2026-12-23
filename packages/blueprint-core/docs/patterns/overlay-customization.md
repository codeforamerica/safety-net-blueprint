---
description: "Change what the blueprint declares with an overlay on top of the untouched base."
---

# Overlay customization

## Summary

A state changes what the blueprint declares with a separate overlay file that the build applies on top of the untouched base, so the base can be upgraded underneath the state's changes and every change is reviewable as a change.

## Use when

- A state needs the blueprint's contracts to differ: another enum value, a field it collects, its own terms, a different step in a state machine, a composition with another section.

## Don't use when

- The change is something every state needs.
  - `use_instead`: A change to the blueprint itself.
- The difference is per environment — where a domain runs, which service answers it.
  - `use_instead`: Routing (patterns/routing.yaml), which is configuration outside the contracts.
- The state needs a domain the blueprint doesn't have.
  - `use_instead`: The state's own contract files, alongside the blueprint's, in the same conventions.

## Rules

- Change what another file declares with an overlay, never by editing it — above all, never by editing a framework file (contract-files.md, change_by_overlay).
- Write overlays in the OpenAPI Overlay format, targeting what they change with JSONPath. The same format changes OpenAPI, state machines, rulesets and compositions.
- Name what an overlay changes: its context with x-domain, or one file with extends, the Overlay Specification's field. Use extends for a file no context owns, such as the framework's shared schemas and components, or for one of a context's documents when more than one has the path. An overlay that changes several is several overlays.
- Make settings for the whole set (relationships.style, events.source) in the set's blueprint.yaml, not in an overlay: they change no document.
- Extend an enum by overlay where the blueprint leaves its values to the state; don't add a free-text field beside it.
- Target items in an array by what they hold, with a filter such as [?(@.id == 'foo')], not by index, so an upgrade that adds items doesn't move the target.
- Check the built result with the same validation as the base; an overlay that breaks a reference or a schema fails there, not when it runs.

## Example

A state adds a value to an enum the blueprint leaves open, renames a field to its own term, and sets relationships to expand in its blueprint.yaml; the build produces the state's contracts, and validate checks them.

## Rationale

packages/blueprint-core/docs/concepts/architecture-patterns.md
