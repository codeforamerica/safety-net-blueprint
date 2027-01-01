---
description: "Set up a contract set's blueprint.yaml: its sources and the settings that apply to all of it."
---

# Contract Sets

A [contract set](../getting-started/glossary.md#contract-set) is the
contracts that describe one system, with a `blueprint.yaml` at its root that
says where they are and how to build them. `blueprint-scaffold project` writes
one ([Start a project](../getting-started/new-domain-builders.md#1-start-a-project)).

## Settings

Settings apply to the whole set, the packages it uses included. A package
can't set them, and they're not [overlays](overlay-guide.md), since they
change no contract. Include only what you change:

```yaml
# blueprint.yaml
sources: [contracts]            # folders holding your contracts; default: this folder

events:
  source: https://example.gov/  # each event's source becomes https://example.gov/intake; default: /intake

relationships:
  style: expand                 # or links-only: how an x-relationship without its own style is written

outputs:
  generators: generated         # where packages' generators write contracts (default)
  dist: dist                    # where they write sites, clients and other files (default)

generators:                     # your own generators, run like a package's
  - command: [node, generators/checklist-page.js]
    phase: build:validate
    description: Writes a printable page of each checklist.

packages:                       # settings for each package you use, under its npm name
  '@codeforamerica/blueprint-explorer':
    brand:
      name: Our services
```

- `relationships.style`: see
  [How the build writes a relationship](../conventions/extensions.md#how-the-build-writes-a-relationship).
- `outputs` and `generators`: see
  [Adding to the build](contract-packages.md#adding-to-the-build).
- `packages`: see [Settings](contract-packages.md#settings) in Contract
  Packages.

`casing: camelCase`, `pagination.style: offset` and `search.style: simple`
are the only values built so far, and the defaults. The schema names others,
such as `cursor` paging. The build stops on those and names the value that
works.

## References

- Smithy's build file lists its model folders, as `sources` does.
- Kustomize's `kustomization.yaml` holds settings such as `namePrefix` beside
  the patches it applies, as `blueprint.yaml` holds settings beside overlays.
- [Build and Release](../concepts/build-and-release.md#2-apply-overlays):
  how the build reads them.
