---
description: "Change contracts, your own or a package's, with overlays, without editing them."
---

# Overlay Guide

An overlay is a small file that changes contracts without editing them: different enum values, more fields, your own words for things. Use it to change contracts that come from a [package](contract-packages.md), so your changes stay when the package is updated, or the framework's own, such as the roles a set has.

## How It Works

The build applies your overlays to the contracts and writes the result to a build folder, which every other tool reads; see [Build and Release](../concepts/build-and-release.md#2-apply-overlays) for when overlays apply, a contract package's own included.

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
```

## Creating a New Overlay

Make a `.yaml` file in an overlays folder, such as `overlays/` beside your `blueprint.yaml`, starting with `overlay: 1.0.0`, then add an action for each change. Overlays use the [OpenAPI Overlay Specification 1.0.0](https://github.com/OAI/Overlay-Specification). An overlay changes documents; settings for the whole set, such as how relationships are written, are in the set's `blueprint.yaml` ([Settings](contract-sets.md#settings)).

```yaml
overlay: 1.0.0
info:
  title: Our ticket changes
  version: 1.0.0
x-domain: tickets
actions:
  - target: $.components.schemas.TicketWritable.properties.priority.enum
    description: We use two priorities
    replace: [normal, urgent]
```

Organize overlay files however you like. The overlay folder is searched, subfolders included, and any `.yaml` file starting with `overlay: 1.0.0` is applied. Files are applied in alphabetical order of their paths, so when one overlay changes what another added, give it a name that sorts later, such as with a number at the front (`10-roles.yaml`, `20-guards.yaml`). An overlay changes one file, named with `extends`, or one domain, named with `x-domain` ([Naming what an overlay changes](#naming-what-an-overlay-changes)), so an overlay that changes several is several overlays.

## Naming what an overlay changes

An action's `target` is a path within a document, so an overlay says which document it means in one of three ways:

- **A domain, with `x-domain`.** Each action applies to the one document in that domain where its path exists. Name a domain's documents this way, a package's included: it keeps working however the package lays out its files. `x-domain` is an extension of ours, named as the Overlay Specification requires extensions to be.
- **A file, with `extends`.** The Overlay Specification's own field, naming the one document the overlay updates. Use it for a file no domain owns, such as the framework's shared schemas and components, or where a domain has two documents with the path. Name one of the set's own files by its path in its source folder, such as `tickets-openapi.yaml`, and a file from the framework or a contract package by its URL, such as `https://contracts.codeforamerica.org/core/defs/enums.yaml`: it matches the document with that URL or `$id`, wherever the build puts the file.
- **Neither.** Each action applies to the one document in the whole set where its path exists.

```yaml
overlay: 1.0.0
info:
  title: Ticket API description
  version: 1.0.0
extends: tickets-openapi.yaml
actions:
  - target: $.info.description
    description: Say what the API is for
    update: Tickets for our help desk.
```

An overlay has one or the other, not both, and one that changes several files or domains is several overlays. An action that matches no document, or several, stops the build, listing every such action and what to name. It doesn't apply to nothing with a warning: an action that stops applying, because a package added a document with the same path, has to be noticed.

An overlay changes contracts. It never changes another overlay, and it changes a package's `blueprint.yaml` only when it names one with `extends`; see [Changing a package's blueprint.yaml](#changing-a-packages-blueprintyaml).

## Overlay Actions

- **Standard actions**, from the Overlay Specification: `update` and `remove`.
- **Extensions of ours**, not in the Overlay Specification: `replace`, `add` and `rename`.

`update` merges as the Overlay Specification says: an object merges into the object already there, property by property, and a list is added to the end of the list already there. Anything else is replaced. To swap a whole list or object, use `replace`.

### Update Values

Change a description or another single value with `update`, or add values to an enum:

```yaml
- target: $.components.schemas.TicketWritable.properties.priority.enum
  description: Add the priority our support team uses
  update:
    - urgent
```

To use other values in place of the enum's, use `replace` ([Replace a Value](#replace-a-value)).

### Set Where an API Runs

Don't overlay `servers`. Where an API runs is an environment's value: the build gives every API in a domain one server, named for it (`${TICKETS_URL}` for `tickets`), and replaces any `servers` an overlay sets, with a warning. Give the address in each environment's `.env` file:

```bash
# environments/production/.env
TICKETS_URL=https://api.example.org/tickets
TRANSCRIPTION_URL=https://api.example.org/transcription
```

See [Release](../concepts/build-and-release.md#7-release).

### Add Properties

Add new fields to an existing schema:

```yaml
- target: $.components.schemas.TicketWritable.properties
  description: Add the fields our help desk tracks
  update:
    building:
      type: string
      description: The building the problem is in.
    assetTag:
      type: string
      description: The tag on the equipment.
```

### Remove Properties

Remove fields you don't use:

```yaml
- target: $.components.schemas.TicketWritable.properties.description
  description: We keep details in comments
  remove: true
```

### Rename Properties

Rename a property to match your own terms. This is an extension of ours: it copies the whole property definition (type, description, pattern, enum and the rest) to the new name and removes the old one:

```yaml
- target: $.components.schemas.TicketWritable.properties.name
  description: Call it a title
  rename: title
```

A rename changes only the property. Change the rest yourself, in the same overlay:

- **`required` lists** that name it, such as the full record's and the create body's. Replace each list:

  ```yaml
  - target: $.components.schemas.Ticket.required
    description: Require the title
    replace: [id, title, createdAt, updatedAt]
  - target: $.components.schemas.TicketCreate.allOf[1].required
    description: Require the title on create
    replace: [title]
  ```

- **Examples**, or the build stops ([An Example No Longer Matches](#an-example-no-longer-matches)):

  ```yaml
  - target: $.components.examples.TicketExample1.value.name
    description: Call it a title, in the example
    rename: title
  ```

A rename can break other contracts that name the field; see [Cross-Artifact Impact of Field Renames](#cross-artifact-impact-of-field-renames).

### Add to an Array

Add items to an existing array with `update`, which keeps the items already there. It's the main way to add to the lists in state machines, rules, SLA types and metrics:

```yaml
- target: $.slaTypes
  description: Add a first-response target
  update:
    - id: first_response
      name: First response
      duration:
        amount: 4
        unit: hours
      warningThresholdPercent: 75
```

Use `replace:` to replace the array entirely.

### Replace a Value

Swap the whole value at a target that exists, with no merging. This is an extension of ours. Where `update:` merges an object into the one already there, `replace:` drops what was there:

```yaml
- target: $.components.schemas.TicketWritable.properties.requester.properties.name
  description: Use a single name field
  replace:
    type: string
    description: The requester's full name.
```

`replace:` can be a `$ref` to a value in another file, read relative to the overlay's file, with a JSON Pointer after `#` to a value within it, such as `#/$defs/Requester`. A `$ref` that can't be read stops the build:

```yaml
- target: $.components.schemas.TicketWritable.properties.requester
  description: Load the requester schema from a separate file
  replace:
    $ref: ./schemas/requester.yaml#/Requester
```

### Add a New Key

Create a new key at a path that must not already exist. This is an extension of ours. Unlike `update:`, `add:` only creates: if the key is there already, the build stops, saying to use `update` or `replace`, rather than overwriting it. Use it most for compositions, where a name that's already taken should stop the build rather than replace what's there.

**Add a new composition:**

```yaml
x-domain: tickets
actions:
  - target: $.compositions.ticketThread
    description: Add a ticket with its comments, as one response
    add:
      resource: Ticket
      endpoint:
        path: /tickets/{ticketId}/thread
      include:
        comments:
          resource: Comment
          bind: ticketId
```

**Add an include to an existing composition:**

```yaml
x-domain: tickets
actions:
  - target: $.compositions.ticketSummary.include.attachments
    description: Add the ticket's attachments to its summary
    add:
      resource: Attachment
      bind: ticketId
```

**Add a section to an existing [sectionView](../concepts/resource-composition.md#sectionview)**, a composition that splits a record into sections someone works through:

```yaml
x-domain: tickets
actions:
  - target: $.compositions.ticketReview.sections.attachments
    description: Add a section for the ticket's attachments
    add:
      resource: Attachment
      bind: ticketId
      index:
        fields: [id, name]
```

`add:` doesn't create the keys above the one it adds. If the parent doesn't exist, such as an `include` the composition doesn't have yet, the build stops. Use `update:` to merge into or create the structure above; use `add:` when the key must be new. To add to an array, use `update:`.

`add:` can be a `$ref` to a value in another file, as `replace:` can, read relative to the overlay's file. A `$ref` that can't be read stops the build:

```yaml
x-domain: tickets
actions:
  - target: $.compositions.ticketThread
    description: Load the composition from a separate file
    add:
      $ref: ./compositions/ticket-thread.yaml
```

## Composition Overlays

Change a domain's [compositions](../concepts/resource-composition.md) with an overlay like any other, naming the domain with `x-domain`, as in the examples above ([Naming what an overlay changes](#naming-what-an-overlay-changes)). See [Overlay extensibility](../concepts/resource-composition.md#overlay-extensibility) in Resource Composition for more.

Use `add:` for new keys, so a name that's already taken stops the build rather than replacing what's there.

## State Machines, Rules, SLA Types and Metrics

Overlays change state machines, rules, SLA types and metrics the same way as OpenAPI documents. One overlay can change both:

```yaml
x-domain: tickets
actions:
  - target: $.components.schemas.TicketWritable.properties.priority.enum   # in the OpenAPI document
    description: Use our priorities
    replace: [normal, urgent]

  - target: $.slaTypes[?(@.id == 'first_response')].duration.amount   # in the SLA types file
    description: Answer within two hours
    update: 2
```

Each action applies to the file that has its target path. Name the overlay's domain with `x-domain` when the same path exists in another domain's files ([Naming what an overlay changes](#naming-what-an-overlay-changes)).

### Filter Expressions

To target one item of an array, use a filter expression:

```
$.arrayName[?(@.field == 'value')].propertyToModify
```

**Change one SLA type:**

```yaml
- target: $.slaTypes[?(@.id == 'first_response')].duration.amount
  description: Answer within two hours
  update: 2
```

**Remove one metric:**

```yaml
- target: $.metrics[?(@.id == 'reopen_rate')]
  description: We don't track reopened tickets
  remove: true
```

Filters match strings, numbers and booleans:

- `[?(@.id == 'first_response')]`: a string
- `[?(@.order == 1)]`: a number
- `[?(@.enabled == true)]`: a boolean

### Quoted names and indexes

A key with a dot or brackets in it, such as a grouped fact or a fact on each item of a list in a rules file, is written as a quoted name:

```yaml
- target: $.rulesets.shippingQuote.outputs['quote.shipping']
  update:
    description: What shipping costs.
- target: $.rulesets.shippingQuote.outputs['parcels[].billableKg']
  remove: true
```

An item can also be picked by its position, counting from the end when negative: `$.machines[0]`, `$.steps[-1]`. Prefer a filter when an item has an id, since a position changes when the list does.

Targets are a subset of JSONPath: dotted names, quoted names, indexes and `==` filters. Anything else, such as a wildcard (`[*]`), a slice (`[0:2]`) or a descendant selector (`..`), is an error naming the target, so an overlay never silently matches nothing.

### State machine targets

A state machine file has a top-level `machines:` array. Use a filter to pick a machine by its `object`, the resource it's for, then its `states`, `actions`, `emits` or `on`. A machine can also have its own `guards`, named conditions its actions use; procedures, and guards every machine shares, are top-level lists. See the [behavioral contract DSL](../concepts/behavioral-contract-dsl.md) for what each holds.

A target must exist, so to add a list a machine or action doesn't have yet, such as an action's first guard, target the machine or action and `update` it with the list. `update` adds to the list when it's there already.

**Add a guard to an action:**

```yaml
- target: $.machines[?(@.object == 'Ticket')]
  description: Name the check the guard uses
  update:
    guards:
      - id: ticketIsAssigned
        description: the ticket is assigned to someone
        condition: has(object.assigneeId)
- target: $.machines[?(@.object == 'Ticket')].actions[?(@.id == 'resolve')]
  description: Only an agent resolves an assigned ticket
  update:
    guards:
      - actors: [agent]
        conditions: [ticketIsAssigned]
```

A guard lets a caller with one of its `actors` roles act when each of its `conditions` holds. `agent` isn't one of the framework's roles: add it ([Adding Roles](#adding-roles)), or validation reports it (`invalid-actor-role`).

**Add a state, an action and its event:**

```yaml
- target: $.machines[?(@.object == 'Ticket')].states
  description: Add an escalated state
  update:
    - id: escalated
- target: $.machines[?(@.object == 'Ticket')].actions
  description: Agents can escalate an open ticket
  update:
    - id: escalate
      description: Escalate the ticket.
      guards:
        - actors: [agent]
      transition: {from: open, to: escalated}
      steps:
        - emit: escalated
- target: $.machines[?(@.object == 'Ticket')].emits
  description: Say when a ticket is escalated
  update:
    - id: escalated
      description: The ticket was escalated.
```

An `emit:` step names one of the machine's `emits:` by its short id; the build expands it to `tickets.ticket.escalated`. The build adds the request too: `POST /tickets/{ticketId}/escalate`. The action's `agent` role needs [Adding Roles](#adding-roles) too.

**Add an event subscription**, here one that gives each new ticket a priority:

```yaml
- target: $.machines[?(@.object == 'Ticket')]
  description: Give new tickets a priority
  update:
    on:
      - type: tickets.ticket.created
        steps:
          - set: {field: priority, value: normal}
```

**Replace a procedure's steps**, for a procedure the file declares:

```yaml
- target: $.procedures[?(@.id == 'assignToQueue')].steps
  description: Route by team
  replace:
    - set: {field: queueId, value: $teamQueue.id}
```

## Target Path Syntax

Targets use JSONPath. Where a schema is in its file decides how its path starts:

- **Schemas in an OpenAPI document**, such as `tickets-openapi.yaml`, are under `components/schemas`, so the target starts with `$.components.schemas.`
- **Schemas in a file of shared schemas**, such as the framework's `defs/enums.yaml`, are where that file puts them, here under `$defs`, so the target starts with `$.$defs.`

### The Whole Document

`$` targets the whole document, as the OpenAPI Overlay specification defines it. An `update` on it merges its keys in, which is how an overlay adds a new top-level key, such as a second sign-in scheme:

```yaml
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: "$"
    description: Callers sign in with OpenID Connect
    update:
      bearerAuth:
        type: openIdConnect
        openIdConnectUrl: https://login.example.org/.well-known/openid-configuration
```

## Relationship Configuration

A field that holds another record's id is a plain string in the contracts. `x-relationship` on the field says which resource it names, and a style says how the build writes the related record into the built contracts. See [References between records](../conventions/resources.md#references-between-records).

### Available styles

| Style | Description |
|-------|-------------|
| `links-only` | Adds a `links` object with URIs to related resources |
| `expand` | Adds the related object beside the id field, which stays, resolved at build time |

### Setting a global default

Set `relationships.style` in the set's `blueprint.yaml`; see [Settings](contract-sets.md#settings). It applies to response schemas only: request body schemas (POST/PUT/PATCH) always keep plain ids. A per-field `style` overrides it, and is honored wherever it appears. Without it, fields with no per-field `style` are left as they are.

### Per-field configuration

Add `x-relationship` to a field, or change its `style`, with an overlay. A per-field `style` overrides the global default:

```yaml
x-domain: tickets
actions:
  - target: $.components.schemas.Ticket.properties.assigneeId
    description: Expand the assignee with some of their fields
    update:
      type: string
      format: uuid
      description: The agent the ticket is assigned to.
      x-relationship:
        resource: Agent
        style: expand
        fields: [id, name, email]
```

- `resource` (required): the schema the id names, such as `Agent`.
- `style` (optional): overrides the global style for this field.
- `fields` (optional, expand only): the fields to include; dot notation reaches into related records.

### What each style produces

**links-only** keeps the id field and adds a read-only `links` object to the schema:

```yaml
# Ticket.assigneeId names an Agent
# Result:
Ticket:
  properties:
    assigneeId:
      type: string
      format: uuid
    links:
      type: object
      readOnly: true
      properties:
        assignee:
          type: string
          format: uri
```

**expand** adds the related object beside the id field, resolved at build time. The new field is named for the id field without its `Id` suffix, the id field stays, and the response shape is fixed, with no query parameters.

Without `fields`, the new field is a `$ref` to the related schema where it's declared, and example data is expanded recursively. A schema in another document, such as another domain's, is referred to by the relative path to that document, not copied into this one. If the related schema has `x-relationship` fields of its own, those are expanded too, in the schema and the example data. Its id fields without `x-relationship` stay plain ids.

```yaml
# x-relationship: { resource: Agent, style: expand }
# Schema result:
Ticket:
  properties:
    assigneeId:
      type: string
      format: uuid
    assignee:
      $ref: '#/components/schemas/Agent'

# With Agent in the agents domain's document instead, x-relationship: { resource: Agent, domain: agents, style: expand }:
#   assignee:
#     $ref: '../agents/agents-openapi.yaml#/components/schemas/Agent'

# Example data result (assuming Agent.teamId has x-relationship: { resource: Team, style: expand }):
# TicketExample1.assignee:
#   id: agent-001
#   name: Jane Smith
#   team:           ← expanded because Agent.teamId also has x-relationship
#     id: team-001
#     name: Hardware
#   deskId: desk-001   ← kept as a plain id: no x-relationship
```

With `fields`, the new field is an object with just those fields:

```yaml
# x-relationship: { resource: Agent, style: expand, fields: [id, name, email] }
# Result:
Ticket:
  properties:
    assignee:
      type: object
      properties:
        id: { type: string, format: uuid }
        name: { type: string }
        email: { type: string, format: email }
```

### Dot notation in fields

Use dot notation in `fields` to reach into related records along a chain of ids. Each segment must be an id field with `x-relationship` on the schema it passes through.

```yaml
# Comment.ticketId → Ticket, Ticket.assigneeId → Agent
x-relationship:
  resource: Ticket
  style: expand
  fields:
    - id              # Ticket.id
    - status          # Ticket.status
    - assignee.id     # Ticket → Agent → id
    - assignee.name
```

Result:

```yaml
Comment:
  properties:
    ticket:
      type: object
      properties:
        id: { type: string, format: uuid }
        status: { type: string }
        assignee:
          type: object
          properties:
            id: { type: string, format: uuid }
            name: { type: string }
```

Dot notation works to any depth. Example data is transformed too: ids are joined across example files to make the nested structure.

You can choose how far along a chain to go for each field:

```yaml
fields:
  - id
  - assigneeId          # the id, as it is
  - assignee.id         # one level: Ticket → Agent
  - assignee.team.name  # two levels: Ticket → Agent → Team
```

### Direction-aware expand

`expand` is for **forward** references: a record pulling in a record it depends on. The build tells direction from the API's paths: a sub-resource (such as `Comment`, served at `/tickets/{ticketId}/comments`) has a back-reference to its parent (`Ticket`), while records under the same parent, and top-level records, have forward references to each other.

The build applies a global `expand` default only to forward references. On a back-reference it would put the parent inside every child, and so inside every place the child appears.

| Configuration | Behavior |
|---|---|
| Global `expand` + forward reference | Expanded |
| Global `expand` + back-reference | `links-only` instead, without a warning; the id stays |
| Per-field `style: expand` + forward reference | Expanded |
| Per-field `style: expand` + back-reference | Requires `fields`: the build stops if `fields` is absent or empty. With `fields`, it's expanded to those fields, as deep as their dot notation goes. |
| Per-field `style: links-only`, either direction | Honored, over the global default |
| Reference to another domain (`domain:` on the `x-relationship`) | Always forward: direction from paths only makes sense within one domain |

**`fields` must not be empty when given.** `fields: []` stops the build: it would otherwise give `type: object, properties: {}` in the schema and `{}` in example data.

**Mutual forward references.** Two schemas at the same level, neither a parent of the other, can both `expand` each other. When example data forms a cycle (such as `ticket-001.assigneeId = agent-001` and `agent-001.currentTicketId = ticket-001`), the build stops expanding at the repeated record, includes only its `{ id }`, and warns, naming the cycle. In the schemas, expanding both in full gives circular `$ref`s in the built contracts: valid OpenAPI, but most code generators and documentation tools can't handle it. The build warns when it finds such a cycle; break it by giving at least one of the two a `fields` list, which gives an inline object rather than a `$ref`.

## Working with Shared Types

A shared schema, such as the framework's `Name` in `defs/identity.yaml`, is referred to with `$ref` by many schemas. There are two ways to change it.

### Approach 1: Modify the shared type via overlay

The change reaches every schema that refers to it.

```yaml
# Add a field to Name, everywhere it's used
extends: https://contracts.codeforamerica.org/core/defs/identity.yaml
actions:
  - target: $.$defs.Name.properties
    description: Add the name a person goes by
    update:
      preferredName:
        type: string
        description: The name the person goes by.
```

### Approach 2: Replace a $ref with an inline schema

Stop using the shared type in one place. Use `replace` to swap a `$ref` for a schema of your own; `update` would merge into the object and keep the `$ref`.

```yaml
x-domain: tickets
actions:
  - target: $.components.schemas.TicketWritable.properties.requester.properties.name
    description: Use a single name field
    replace:
      type: string
      description: The requester's full name.
```

## Adding Roles

The roles a set has are the values of `RoleType`, in the framework's `defs/enums.yaml`. Add your own with an overlay, so guards can name them:

```yaml
overlay: 1.0.0
info:
  title: Ticket roles
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/defs/enums.yaml
actions:
  - target: "$.$defs.RoleType.enum"
    description: Agents work tickets
    update: [agent]
```

See [Roles](../conventions/security.md#roles) in the security conventions.

## Changing a package's blueprint.yaml

A set's overlay can change how a package it uses is configured, such as replacing one of the package's generators with the set's own. Name the package's `blueprint.yaml` with `extends`, by its path in the set:

```yaml
overlay: 1.0.0
info:
  title: Use our own tool generator
  version: 1.0.0
extends: packages/@x/assistant/blueprint.yaml
actions:
  - target: $.generators[?(@.phase == 'build:validate')]
    remove: true
```

Then list the set's own generator under `generators` in its `blueprint.yaml`. The build applies these overlays as it loads the set, before any generator runs, so every generator and validator reads each package as the set has it. Only the set's own overlays can do this: a package's overlay, or an overlay a generator returns, that extends a `blueprint.yaml` stops the build, since generators would already have read it.

## Environment Overlays

An environment's overlay, in the same format, is applied at release rather than at build, changes only how that environment's callers sign in, and is kept apart from the set's overlays; see [Release](../concepts/build-and-release.md#7-release) for it and for writing a value that differs by environment as a `${NAME}` placeholder.

## Best Practices

### Use Descriptive Actions

Give each action a `description`, which the build's messages name it by:

```yaml
- target: $.components.schemas.TicketWritable.properties.priority.enum
  description: We use two priorities  # Good
  replace: [...]
```

### Keep Overlays Focused

Each action should do one thing. Don't combine unrelated changes:

```yaml
# Good: separate actions
- target: $.components.schemas.TicketWritable.properties.priority.enum
  description: Use our priorities
  replace: [...]

- target: $.components.schemas.TicketWritable.properties
  description: Add the building field
  update:
    building: {...}

# Avoid: combining unrelated changes in one action
```

### Cross-Artifact Impact of Field Renames

An overlay that renames a field or changes enum values can break other contracts that name them: a guard that reads a field that's no longer there, or an annotation whose path no longer matches its schema.

For `status` fields and other enums whose values come from a state machine, use [`x-enum-source`](../conventions/extensions.md#x-enum-source) instead of listing an `enum:`. The build fills in the state ids, so a renamed state reaches the OpenAPI document without an overlay of its own.

When renaming a field, check for references in:

- `*-state-machine.yaml`: CEL `if:` and `condition:` expressions, `set: {field:}` steps, context binding `from:` paths
- `*-compositions.yaml`: `bind:` field names and `fields:` lists
- `*-annotations.yaml`: dot-notation field paths (such as `ticket.labels[]`)
- `*-sla-types.yaml`: field names in CEL conditions (`pauseWhen` and the rest), read as `object.FIELD`
- `*-metrics.yaml`: field names in CEL `filter` expressions, read as `item.FIELD`

Validation runs after overlays are applied, as part of the build, and reports these. See [Field references across contracts](../../../blueprint-cli/docs/validation.md#field-references-across-contracts) for every check.

### Test After Changes

Build after changing an overlay, which applies it and validates the result:

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
```

### Say Why

Add comments in the overlay saying why a change is needed:

```yaml
actions:
  # Our support team works two priorities, agreed with operations
  - target: $.components.schemas.TicketWritable.properties.priority.enum
    description: Our priorities
    replace:
      - normal
      - urgent      # answered the same day
```

## Troubleshooting

### Target Not Found or in Several Files

The build stops with an error like this:

```
An overlay can't be applied:
  - Target $.components.schemas.TicketWritable.properties.building does not exist in any file of tickets (action: "Remove building")
  - Target $.info.description exists in 6 files (scenarios/tickets.arazzo.yaml, tickets-openapi.yaml, packages/@codeforamerica/blueprint-core/domains/platform/platform-events-openapi.yaml, ...). Name the context the overlay changes with x-domain, or the one file with extends (action: "Describe the API")
```

**Cause:** No document has the target path, or more than one does and the overlay doesn't say which it means.

**Fix:** For a path that doesn't exist, check the document's structure and correct the path. For a path in several files, name the domain with `x-domain` at the overlay's top level ([Naming what an overlay changes](#naming-what-an-overlay-changes)). When the path is in more than one file of the domain too, as `$.info.description` is in both `tickets-openapi.yaml` and the domain's scenario, name the one file with `extends` instead.

### An Example No Longer Matches

The build stops with an error like this:

```
The overlays leave examples that don't match their schemas. Change each example with an overlay too, so it uses values the set accepts:
  - TicketExample1 in tickets-openapi.yaml no longer matches its schema as the overlays change it: /priority: must be one of normal, urgent (changed by: We use two priorities)
```

**Cause:** An overlay changed a schema, here replacing the priorities with the ones the set uses, and an example in the same document still has a value the schema no longer accepts. Examples are documentation: the API reference shows them, and Try it sends a request example, so one the set doesn't accept is wrong for it.

**Fix:** Change the example in the same overlay:

```yaml
  - target: $.components.examples.TicketExample1.value.priority
    description: Use one of our priorities
    update: urgent
```

### Overlay Not Applied

If your changes don't appear in the build:

1. Build again: `npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build`
2. Check that the file starts with `overlay: 1.0.0` and is in the folder `--overlay` names.

### Validation Errors After Overlay

The build validates the set after applying overlays. Each finding names its rule, the file and the path within it, such as an enum value a guard uses that an overlay removed. Fix the overlay, or change the other contract with an overlay too.

## Not built yet

Two relationship styles the schema names aren't implemented, and the build stops on either: `include`, which would send each related record once, in an `included` list beside the response's own records, as the JSON:API standard does; and `embed`, which would always put the related records inside the response.

## Reference

- [OpenAPI Overlay Specification](https://github.com/OAI/Overlay-Specification)
