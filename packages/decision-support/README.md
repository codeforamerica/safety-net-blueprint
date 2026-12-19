# @codeforamerica/blueprint-decision-support

> Suggestions put in front of a person acting on a record, and their decision on each — a context for Blueprint contract sets

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What it is

The `decision-support` context: a suggestion is something put in front of a person to help them act on a record — a change to make, or something to look into — and their decision on it. A suggestion can come from an assistant, a rule or another person; nothing in it is specific to AI. Accepting one that proposes a change makes the change, as the person who accepted it.

It works like a library: the kinds of record a suggestion can be about, who proposes it, and what its evidence cites are the records of whoever uses it, so they add them.

## Using it

Depend on it, and the build includes it:

```bash
npm install @codeforamerica/blueprint-decision-support
```

Then say what your suggestions point at, with overlays on its contracts (`x-domain: decision-support`) that append to each type field's `enum` and map each value to a resource:

- **`subjectType`**, what an informing suggestion is about. Required: the build fails until something adds a value.
- **`authorType`**, what proposed it, and **`sourceType`**, what its evidence cites. Optional: the build warns, and the field can't be given.

Add categories, if you want them, in a `suggestion-categories` registry of your own in `decision-support`, following [`contracts/schemas/suggestion-categories-schema.yaml`](contracts/schemas/suggestion-categories-schema.yaml), or a schema of your own that extends it. Files of that type combine with this package's, which has no entries.

The harness's intake shows both: [`overlays/decision-support-types.yaml`](../blueprint-harness/packages/intake/contracts/overlays/decision-support-types.yaml) and [`decision-support-registry-suggestion-categories.yaml`](../blueprint-harness/packages/intake/contracts/decision-support-registry-suggestion-categories.yaml).

## What's included

| File | What it is |
|---|---|
| `contracts/decision-support-suggestions-openapi.yaml` | The API: list, propose and read suggestions |
| `contracts/decision-support-suggestions-state-machine.yaml` | Their lifecycle: accept, dismiss, expire |
| `contracts/decision-support-registry-suggestion-categories.yaml` | The categories, with no entries |
| `contracts/schemas/suggestion-categories-schema.yaml` | What a category says |

The design is in [docs/decision-support.md](docs/decision-support.md).
