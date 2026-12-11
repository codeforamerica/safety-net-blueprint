# Contract Sets

## Sources

A set's `blueprint.yaml` lists in `sources` the folders that hold the set's contracts, relative to the `blueprint.yaml`, as Smithy's build file lists its model folders. It defaults to the folder the `blueprint.yaml` is in.

```yaml
# blueprint.yaml
sources: [src]
```

## Settings

Choices that apply to the whole set, the packages it uses included, are settings, in the set's `blueprint.yaml` beside its contracts, as Kustomize's `kustomization.yaml` holds `namePrefix` beside the patches it applies. They change no document, so they aren't an overlay's. A package a set uses can't make them. See [Build and Release](../architecture/build-and-release.md#1-apply-overlays) for how the build reads them.

```yaml
# blueprint.yaml
sources: [src]
events:
  source: https://dss.ca.gov/
relationships:
  style: expand
```

| Setting | Options | Default | Description |
|-----|---------|---------|-------------|
| `capabilities` | the framework's capabilities, such as `transcripts`, `suggestions` | none | The framework's optional capabilities the set includes. |
| `events.source` | a URL ending in `/` | none | Where the system's events are from: each event's CloudEvents `source` is this followed by its context (`https://dss.ca.gov/intake`). Without it, an event's source is its context alone (`/intake`). Event types aren't changed. |
| `relationships.style` | `links-only`, `expand`, `include`, `embed` | none (metadata only) | Default style for every `x-relationship` without a style of its own. `include` and `embed` aren't implemented yet. See [Relationship Configuration](overlay-guide.md#relationship-configuration). |
| `casing` | `camelCase`, `snake_case` | `camelCase` | How field names are written on the wire. **Only `camelCase` works so far**. |
| `pagination.style` | `offset`, `cursor`, `page`, `links` | `offset` | Pagination strategy for list endpoints. **Only `offset` works so far**. |
| `search.style` | `simple`, `filtered`, `post-search` | `simple` | Search query pattern. **Only `simple` works so far**. |

Only include settings you want to change.
