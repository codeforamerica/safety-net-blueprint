---
description: "Set up a contract set's blueprint.yaml: its sources and the settings that apply to all of it."
---

# Contract Sets

A [contract set](../getting-started/glossary.md#contract-set) is the
contracts that describe one system. Its `blueprint.yaml`, at its root, says
where its contracts are and holds its settings. `blueprint-scaffold project`
writes one; see
[Start a project](../getting-started/new-domain-builders.md#1-start-a-project).

## Sources

A set's `blueprint.yaml` lists in `sources` the folders that hold the set's contracts, relative to the `blueprint.yaml`, as Smithy's build file lists its model folders. It defaults to the folder the `blueprint.yaml` is in.

```yaml
# blueprint.yaml
sources: [contracts]
```

## Settings

Choices that apply to the whole set, the packages it uses included, are settings, in the set's `blueprint.yaml` beside its contracts, as Kustomize's `kustomization.yaml` holds `namePrefix` beside the patches it applies. They change no document, so they don't belong in an [overlay](overlay-guide.md). A package a set uses can't make them. See [Build and Release](../concepts/build-and-release.md#2-apply-overlays) for how the build reads them.

```yaml
# blueprint.yaml
sources: [contracts]
events:
  source: https://example.org/
relationships:
  style: expand
```

| Setting | Options | Default | Description |
|-----|---------|---------|-------------|
| `events.source` | a URL ending in `/` | none | Where the system's events are from: each event's CloudEvents `source` is this followed by its domain (`https://example.org/tickets`). Without it, an event's source is its domain alone (`/tickets`). Event types aren't changed. |
| `relationships.style` | `links-only`, `expand` | relationships are left as written | Default style for every `x-relationship` without a style of its own. See [How the build writes a relationship](../conventions/extensions.md#how-the-build-writes-a-relationship). |
| `casing` | `camelCase` | `camelCase` | How field names are written on the wire. |
| `pagination.style` | `offset` | `offset` | How list endpoints page. |
| `search.style` | `simple` | `simple` | How list endpoints take search criteria. |
| `outputs.generators`, `outputs.dist` | a folder in the build's output | `generated`, `dist` | Where the files packages' generators add go. See [Adding to the build](contract-packages.md#adding-to-the-build). |
| `packages` | a section for each package, under its npm name | none | The set's settings for the packages it uses. See [Settings](contract-packages.md#settings) in Contract Packages. |

Only include settings you want to change.

## Not built yet

The schema for `blueprint.yaml` names some values nothing implements yet, and the build stops on any of them, naming the value that works: `relationships.style` `include` and `embed`, `casing` `snake_case`, `pagination.style` `cursor`, `page` and `links`, and `search.style` `filtered` and `post-search`.
