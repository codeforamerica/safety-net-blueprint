---
description: "Annotations and registries: how contracts record notes on their elements, such as why a field exists and where a requirement comes from."
---

# Contract Metadata

How contracts carry notes about their own elements: where a requirement comes
from, which data is sensitive, what a person sees a field or an action called.
This page covers registries, annotation files, validation, overlays, the
generated client and the runtime API.

## Overview

Contract metadata attaches machine-readable information, such as citations,
data classifications and labels, to elements of the contracts: fields,
state machine actions and states, registry entries, events and ruleset facts.

Without it, there's no machine-readable way to know which fields a policy
requires and which are a design choice, which data is sensitive, or which
actions have compliance consequences. That knowledge would sit in prose and
descriptions, where it can't be queried, versioned with the contracts, or
read by an app at runtime.

There are two layers:

- **[Registries](../getting-started/glossary.md#registry):** named lists of
  entries with stable ids, such as a list of the policies a system follows.
  An entry exists whether or not anything cites it. A registry belongs to a
  domain, and its type is any name the domain gives it (`policies`,
  `ticket-categories`).
- **Annotations:** notes keyed to one element of a contract. An annotation can
  cite registry entries by id, carry a data classification, or hold any other
  property. Annotations belong to a domain.

A registry entry becomes relevant to an element when an annotation cites it.

## Contract files

| File | Purpose |
|------|---------|
| `{domain}-registry-{type}.yaml` | A domain's registry of one type, keyed by stable id |
| `{domain}-annotations.yaml` | A domain's annotations, keyed by element |
| `schemas/registry-schema.yaml` | The framework's JSON Schema for every registry file |
| `schemas/annotations-schema.yaml` | The framework's JSON Schema for every annotation file |

A file's kind comes from the schema its `$schema` names, so the file names
above are a convention. A domain can split its annotations, or a registry of
one type, across several files; the tools combine them. See
[Decision 1](../decisions/contract-metadata-0001-separate-policy-and-annotation-files.md)
and [Decision 3](../decisions/contract-metadata-0003-multiple-file-support.md).

## Annotation file format

Each section of an annotation file annotates one kind of element. A property
named for a registry type cites entries of that registry: the domain's own,
or another domain's that `registryDomains` lists it under. Here the `tickets`
domain cites its own `policies` registry:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/annotations-schema.yaml
domain: tickets

schema:
  ticket.reporterEmail:
    dataClassification: [pii]
    label: Your email
    policies: [contact_data_retention]

operations:
  ticket.resolve:
    label: Mark resolved
    policies: [resolution_notice]

state-machine:
  ticket.open:
    label: Open

registry:
  ticket-categories.billing:
    label: Billing question

events:
  tickets.ticket.resolved:
    policies: [resolution_notice]

facts:
  priority.isUrgent:
    description: The ticket needs an answer within the hour.
```

To cite another domain's registry, list its type under that domain:
`registryDomains: { platform: [policies] }`.

### Sections

**`schema`** — Data model fields. Keys are paths from the resource, in
dot-and-bracket notation (`ticket.reporterEmail`, `order.items[].sku`).
Annotate at any level: a collection (`order.items[]`), a sub-object
(`order.shippingAddress`), or one field. A key can also name one value of an
enum field, by the field's path and the value (`ticket.channel.email`).

**`operations`** — State machine actions, keyed by the machine's object and
the action's id (`ticket.resolve`). An action and the request the build
generates for it are the same thing, so one key covers both.

**`state-machine`** — State machine states, keyed by the object and the
state's id (`ticket.open`). A field whose values are a machine's states,
through `x-enum-source: states[].id`, takes its values' annotations from here.

**`registry`** — Registry entries, keyed by the registry type and the entry's
id (`ticket-categories.billing`). The registry is the domain's own, unless
`registryDomains` lists its type under another. A field whose values are a
registry's entries, through `x-enum-source`, takes its values' annotations
from here, so a set that adds an entry annotates it the same way.

**`events`** — Events, keyed by event type (`tickets.ticket.resolved`).

**`facts`** — [Ruleset](rules-contracts.md) facts, keyed by the ruleset and
the fact's path (`priority.isUrgent`). A fact in a group keeps its whole path,
as does a fact on each item of a list (`review.months[].qualifies`).

### Annotation properties

The framework defines two:

| Property | Type | Description |
|----------|------|-------------|
| `policies` | `string[]` | Ids of entries in a `policies` registry that apply to this element |
| `dataClassification` | `string[]` | Kinds of sensitive data the element holds, from the list below |

`dataClassification` takes one or more of the framework's two values, and
any a set adds:

- `pii`: personally identifiable information, which identifies a person, such
  as a name, an address, a date of birth or a government id number.
- `phi`: protected health information.

A set that handles other kinds of regulated data adds a value for each with
an overlay on the framework's `defs/extensions.yaml`, as the
[extensions conventions](../conventions/extensions.md#values) show.

A classification on a key applies to everything under it: one on
`order.shippingAddress` covers each of its fields. Validation checks the
values, and the Explorer's data dictionaries and the generated clients read
them. The contracts say only which fields need protecting; how they're
protected, such as encryption and masking in logs, is up to the deployment.
See [Decision 7](../decisions/contract-metadata-0007-dataclassification-vocabulary-and-inheritance.md).
The [extensions conventions](../conventions/extensions.md#x-data-classification)
also describe an `x-data-classification` extension on the OpenAPI field
itself, which takes the same values.

Every other property is open, so a package or set can add its own without
changing the schema. Common ones:

- `label`: what a person sees the element called, such as an action's button,
  a field, a value, a state or a registry entry.
- `description`: a sentence about the element for the person using an app,
  beside its label. The contracts' own descriptions are for developers.
- A property named for any registry type, such as `ticket-categories`, which
  cites that registry's entries as `policies` does.

## Registry file format

A registry file declares its domain, its type, and its entries, keyed by
stable id. Each entry has a `description`, and whatever other fields its type
needs, such as a citation for a policy:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
domain: tickets
type: policies

entries:
  resolution_notice:
    description: "The reporter is told when their ticket is resolved."
    citation: "Support Policy § 4.2"
    citationUrl: "https://example.org/support-policy#4-2"

  contact_data_retention:
    description: "Contact details are deleted 90 days after a ticket closes."
    citation: "Data Retention Policy § 2"
```

Entry ids are stable across versions. Renaming one is a breaking change: add a
new id and mark the old one `deprecated: true` rather than renaming it. See
[Decision 6](../decisions/contract-metadata-0006-citation-url.md) for
`citationUrl`.

## Validation

Annotation and registry files are checked by `blueprint-validate`, at two
levels:

**Schema validation** — the file must match its schema. Structural errors,
such as a missing required field, a wrong type, or a key in the wrong form,
are errors.

**Cross-reference validation** — every key in every section must name
something that exists. A key that matches nothing is an error
(`unknown-annotation-{section}-key`), since an annotation attached to nothing
would silently stop appearing anywhere. Keys resolve against:

| Section | Resolves against |
|---------|-----------------|
| `schema` | OpenAPI component schemas, the annotation's own domain's first, with their fields, sub-resources and enum values |
| `operations` | State machine actions, as `{object}.{action}` |
| `state-machine` | State machine states, as `{object}.{state}` |
| `registry` | Entries of the domain's registry of that type, or the domain `registryDomains` names |
| `events` | AsyncAPI channels, including the generated `*-events-asyncapi.yaml` |
| `facts` | Facts of the annotation's own domain's compiled rulesets |

A cited registry entry that doesn't exist is an error too
(`unknown-registry-citation`), and so is a type `registryDomains` lists under
a domain that has no such registry (`registry-domains`).

Validation runs on the build, after overlays, so an annotation can name an
element that an overlay adds.

## Overlay extensibility

The build applies overlays to annotation and registry files as it does to
every other contract, with the same [overlay actions](../guides/overlay-guide.md#overlay-actions).

A set adds entries to a registry with a registry file of its own that declares
the same domain and type, since files of one domain and type combine. An
overlay changes documents already in the set, so it can't add a file:

```yaml
# support-registry-policies.yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
domain: tickets
type: policies

entries:
  escalation_contact:
    description: "An escalated ticket names a contact in the support team."
    citation: "Support Policy § 6.1"
```

It changes a package's annotations with an overlay that names the domain with
`x-domain`:

```yaml
overlay: 1.0.0
info:
  title: Ticket annotations
  version: 1.0.0
x-domain: tickets
actions:
  - target: $.schema
    description: Classify the assignee field
    update:
      ticket.assigneeId:
        dataClassification: [pii]

  - target: $.operations['ticket.escalate'].policies
    description: Cite the set's own policy beside the package's
    update:
      - escalation_contact
```

The second action adds to a `policies` list the package's annotation already
has; an action whose target isn't there stops the build.

Because annotation properties are open, a set can add properties the
framework doesn't define without changing the schema.

## TypeScript client integration

`blueprint-generate-ts-clients` compiles each domain's annotation files into
its generated client, as `Annotations` on the domain's namespace, with no
separate import:

```typescript
tickets.Annotations.schema['ticket.reporterEmail']
// → { dataClassification: ['pii'], label: 'Your email', policies: ['contact_data_retention'] }
```

`Annotations` is a typed `as const` object with one sub-object per section,
read with no runtime fetch. Overlays are applied at build time, so the
generated client has the set's annotations. For registry entries, such as a
policy's citation, use the platform's registry API.

## Runtime API

The [platform](platform.md) serves every registry the contracts declare, for
apps, tooling, and anything that can't bundle the generated client. These
requests come with the framework in every contract set, and read the registry
files themselves, so a new registry type is served with nothing added:

```
GET /platform/registry                              the registries, by domain and type, with their entry counts
GET /platform/registry/{domain}/{type}              a registry's entries, such as /platform/registry/tickets/policies
GET /platform/registry/{domain}/{type}/{entryId}    one entry
```

A registry is the list of the domain that owns it
([Registry entry](platform.md#registry-entry)). Every file of that domain and
type contributes, and an entry id two files define is an error. See the
framework's `platform-registries-openapi.yaml` for the schema. An entry has its
`id`, its `description`, and whatever fields its type defines.

Annotations have no runtime endpoint: clients read them from the generated
client. See [Decision 4](../decisions/contract-metadata-0004-annotation-endpoint-placement.md)
for where one would go, and
[Decision 9](../decisions/contract-metadata-0009-annotation-filtering-is-a-client-side-concern.md)
for why filtering happens in the client.

## Key design decisions

| # | Decision | Summary |
|---|----------|---------|
| 1 | [Separate policy and annotation files](../decisions/contract-metadata-0001-separate-policy-and-annotation-files.md) | Registry entries stand alone; annotations cite them by id |
| 2 | [Annotation file sections](../decisions/contract-metadata-0002-annotation-file-sections.md) | Sections by the kind of element annotated, so each key is checked against the right contract. Superseded by Decision 10. |
| 3 | [Multiple file support](../decisions/contract-metadata-0003-multiple-file-support.md) | Registries and annotations can be split across files |
| 4 | [Annotation endpoint placement](../decisions/contract-metadata-0004-annotation-endpoint-placement.md) | Where a runtime annotations endpoint would go. Superseded by Decision 11. |
| 5 | [Element path format](../decisions/contract-metadata-0005-element-path-format.md) | Dot-and-bracket notation borrowed from JSONPath, from the resource, with explicit array brackets |
| 6 | [Citation URL](../decisions/contract-metadata-0006-citation-url.md) | Optional `citationUrl` beside the display `citation` |
| 7 | [dataClassification vocabulary](../decisions/contract-metadata-0007-dataclassification-vocabulary-and-inheritance.md) | A schema-enforced vocabulary that a set can extend |
| 8 | [Relevance and strength](../decisions/contract-metadata-0008-programs-property-and-strength.md) | An open property naming who an element matters to, with how strongly for each (`required`, `preferred` or `optional`); the framework doesn't define it. Superseded by Decision 12. |
| 9 | [Annotation filtering is a client-side concern](../decisions/contract-metadata-0009-annotation-filtering-is-a-client-side-concern.md) | Clients filter annotations from the generated client; the server has no filter parameter |
| 10 | [A section for each kind of element](../decisions/contract-metadata-0010-a-section-for-each-kind-of-element.md) | `schema`, `operations`, `state-machine`, `registry`, `events` and `facts`; operations are state machine actions, as `{object}.{action}` |
| 11 | [Annotations reach apps through the generated client](../decisions/contract-metadata-0011-annotations-reach-apps-through-the-generated-client.md) | No annotations endpoint: apps read them from the generated client, and the Explorer shows them |
| 12 | [`programs` is not a framework property](../decisions/contract-metadata-0012-programs-is-not-a-framework-property.md) | A package that needs it adds it as an open property; the safety net's is a list of program ids |
