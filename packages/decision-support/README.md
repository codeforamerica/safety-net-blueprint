# @codeforamerica/contracts-decision-support

> Suggestions put in front of a person acting on a record, and their decision on each — a domain for Blueprint contract sets

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What it is

The `decision-support` [domain](../blueprint-core/docs/concepts/domains.md): a suggestion is something put in front of a person to help them act on a record — a change to make, or something to look into — and their decision on it. A suggestion can come from an assistant, a rule or another person; nothing in it is specific to AI. Accepting one that proposes a change makes the change, as the person who accepted it.

It works like a library: the kinds of record a suggestion can be about, who proposes it, and what its evidence cites are the records of whoever uses it, so they add them.

## Using it

Depend on it, and the build includes it:

```bash
npm install @codeforamerica/contracts-decision-support
```

## What you provide

**Settings:** none.

**Lists to fill:** registries this package ships empty.

| Registry | Lists | |
|---|---|---|
| `suggestion-subjects` | What an informing suggestion can be about | Required |
| `suggestion-authors` | What can propose a suggestion | Optional |
| `suggestion-evidence-sources` | What a suggestion's evidence can cite | Optional |
| `suggestion-categories` | What a suggestion points out or proposes | Optional |

- **To add entries:** write a registry file of the same type, with `domain: decision-support`. Files of one type combine, from any package.
- **Required:** the build fails until something adds an entry.
- **Optional:** the build warns, and that part can't be used.
- **Subjects, authors, evidence sources:** follow core's [`record-kinds-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/base-contracts/schemas/record-kinds-schema.yaml). Each entry id is a value, in snake_case, naming a resource or `external: true`.
- **Categories:** follow [`suggestion-categories-schema.yaml`](contracts/schemas/suggestion-categories-schema.yaml), or a schema that extends it.
- **Example:** the harness's intake, the `intake-registry-suggestion-*` files in [`packages/intake/contracts/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-harness/packages/intake/contracts).

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/record-kinds-schema.yaml
domain: decision-support
type: suggestion-subjects
entries:
  ticket:
    description: A support ticket.
    resource: Ticket
    domain: tickets
```

## What's included

| File | What it is |
|---|---|
| `contracts/decision-support-suggestions-openapi.yaml` | The API: list, propose and read suggestions |
| `contracts/decision-support-suggestions-state-machine.yaml` | Their lifecycle: accept, dismiss, expire |
| `contracts/decision-support-registry-suggestion-*.yaml` | The four lists you fill, with no entries |
| `contracts/schemas/suggestion-categories-schema.yaml` | What a category says |

The design is in [docs/decision-support.md](docs/decision-support.md).
