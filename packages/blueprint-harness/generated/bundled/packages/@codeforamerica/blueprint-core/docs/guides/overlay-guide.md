---
description: "Change contracts, your own or a package's, with overlays, without editing them."
---

# Overlay Guide

An overlay is a patch for contracts: a YAML file of changes the build applies
to them, such as narrowing a package's ticket priorities to the two your help
desk uses. Use one to change contracts you don't edit, a
[package's](contract-packages.md) or the framework's own (such as the roles a
set has): a copy you edit would have to be merged by hand with each package
update, while an overlay is applied again to each new version. A setting for
the whole set that changes no contract, such as how relationships are
written, goes in the set's `blueprint.yaml` instead
([Settings](contract-sets.md#settings)).

## Add an overlay

1. In your project's `overlays` folder, create a file:

   ```yaml
   # overlays/ticket-priorities.yaml
   overlay: 1.0.0       # the Overlay Specification version; a .yaml file without it isn't applied
   info:
     title: Our ticket changes
     version: 1.0.0
   x-domain: tickets    # what it changes: see Naming what an overlay changes
   actions:
     # Say why in a comment: our support team works two priorities, agreed with operations
     - target: $.components.schemas.TicketWritable.properties.priority.enum   # a path in the document
       description: We use two priorities   # the build's messages name the action by this
       replace: [normal, urgent]            # one change per action; keep unrelated changes apart
   ```

1. Build your project, which applies the overlays and validates the result:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

The build searches the overlay folder, subfolders included, and applies the
files in alphabetical order of their paths. When one changes what another
added, give it a name that sorts later, such as `10-roles.yaml` and
`20-guards.yaml`. Every other tool reads the build folder; see
[Build and Release](../concepts/build-and-release.md#2-apply-overlays) for
when overlays apply, a contract package's own included.

## Naming what an overlay changes

An action's `target` is a path within one document, so each overlay names
the documents it means, with `x-domain` or `extends`:

```yaml
overlay: 1.0.0
info:
  title: Ticket API description
  version: 1.0.0
extends: tickets-openapi.yaml
# extends, the Overlay Specification's own field, names one document: a set's
# file by its path in its source folder; a framework or package file by its
# URL, such as https://contracts.codeforamerica.org/core/defs/enums.yaml,
# matching the document with that URL or $id wherever the build puts it. Use
# it for a file no domain owns, such as the framework's shared schemas and
# components, or when a domain has two documents with the path, as here.
#
# x-domain: tickets
# x-domain, an extension of ours named as the specification requires, applies
# each action to the one document of the domain that has its path. Use it for
# a domain's documents, a package's included: it keeps working however the
# package lays out its files.
#
# With neither, each action applies to the one document in the whole set that
# has its path.
actions:
  - target: $.info.description   # also in the domain's scenario, so x-domain wouldn't do
    description: Say what the API is for
    update: Tickets for our help desk.   # a single value: update replaces it
```

An overlay has one or the other, not both, so one that changes several files
or domains is several overlays. An action that matches no document, or
several, stops the build, which lists every such action and what to name
([Target Not Found or in Several Files](#target-not-found-or-in-several-files)).
It isn't skipped with a warning, so an action that stops applying, because a
package added a document with the same path, gets noticed.

An overlay never changes another overlay. It changes a package's
`blueprint.yaml` only when it names one with `extends`
([Changing a package's blueprint.yaml](#changing-a-packages-blueprintyaml)).

## Overlay Actions

| Action | What it does | From |
| --- | --- | --- |
| `update` | Merges an object into the one there, property by property; adds a list's items to the end of the list there; replaces anything else | Overlay Specification |
| `remove: true` | Removes the target; with a filter, every item it matches | Overlay Specification |
| `replace` | Swaps the whole value at a target that exists, with no merging; can be a `$ref` | Ours |
| `add` | Creates a key that must not exist yet; can be a `$ref` | Ours |
| `rename` | Moves a property's whole definition (type, description, pattern, enum and the rest) to a new name | Ours |

Each task below is one or more actions in an overlay's `actions` list. Build
after each change.

### Change a value

```yaml
- target: $.components.schemas.TicketWritable.properties.priority.enum
  description: Add the priority our support team uses
  update: [urgent]   # added to the enum's values; to use other values in its place, replace
```

### Add a field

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

### Remove a field

```yaml
- target: $.components.schemas.TicketWritable.properties.description
  description: We keep details in comments
  remove: true
- target: $.components.examples.TicketExample1.value.description   # and from examples, or the build stops
  description: We keep details in comments, in the example
  remove: true
```

### Rename Properties

A rename changes only the property, so change what names it in the same
overlay.

1. Rename the property:

   ```yaml
   - target: $.components.schemas.TicketWritable.properties.name
     description: Call it a title
     rename: title
   ```

1. Replace each `required` list that names it, such as the full record's and
   the create body's:

   ```yaml
   - target: $.components.schemas.Ticket.required
     description: Require the title
     replace: [id, title, createdAt, updatedAt]
   - target: $.components.schemas.TicketCreate.allOf[2].required
     description: Require the title on create
     replace: [title]
   ```

1. Rename it in examples, or the build stops
   ([An Example No Longer Matches](#an-example-no-longer-matches)):

   ```yaml
   - target: $.components.examples.TicketExample1.value.name
     description: Call it a title, in the example
     rename: title
   ```

1. Change other contracts that name it
   ([Cross-Artifact Impact of Field Renames](#cross-artifact-impact-of-field-renames)).
1. Build your project.

### Add to an Array

`update` keeps the items already there. It's the main way to add to the lists
in state machines, rules, SLA types and metrics:

```yaml
- target: $.slaTypes
  description: Add a resolution target
  update:            # to swap the whole list, replace
    - id: resolution
      name: Resolution
      duration:
        amount: 3
        unit: days
      warningThresholdPercent: 75
```

### Replace a Value

```yaml
- target: $.components.schemas.TicketWritable.properties.requester.properties.name
  description: Use a single name field
  replace:           # drops what was there; update would merge into it
    type: string
    description: The requester's full name.

- target: $.components.schemas.TicketWritable.properties.requester
  description: Load the requester schema from a separate file
  replace:
    $ref: ./schemas/requester.yaml#/Requester   # read relative to the overlay's file, with a
                                                # JSON Pointer after #; one that can't be read stops the build
```

### Add a New Key

`add` only creates. If the key is there already the build stops, saying to
use `update` or `replace`, rather than overwriting it. If its parent isn't
there, such as an `include` a composition doesn't have yet, the build stops
too: use `update` to create or merge into the structure above, and to add to
an array.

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

  - target: $.compositions.ticketSummary.include.attachments
    description: Add the ticket's attachments to its summary
    add:
      resource: Attachment
      bind: ticketId

  # A section of a sectionView, a composition that splits a record into
  # sections someone works through
  - target: $.compositions.ticketReview.sections.attachments
    description: Add a section for the ticket's attachments
    add:
      resource: Attachment
      bind: ticketId
      index:
        fields: [id, name]

  - target: $.compositions.ticketTimeline
    description: Load the composition from a separate file
    add:
      $ref: ./compositions/ticket-timeline.yaml   # as replace's $ref: relative to the overlay; unreadable stops the build
```

See [sectionView](../concepts/resource-composition.md#sectionview).

### Composition Overlays

Change a domain's [compositions](../concepts/resource-composition.md) with an
overlay like any other, naming the domain with `x-domain`, as in
[Add a New Key](#add-a-new-key). Use `add` for new keys, so a name that's
already taken stops the build rather than replacing what's there. See
[Overlay extensibility](../concepts/resource-composition.md#overlay-extensibility).

### Set Where an API Runs

Don't overlay `servers`. Where an API runs is an environment's value: the
build gives every API in a domain one server, named for it, and replaces any
`servers` an overlay sets, with a warning. Give the address in each
environment's `.env` file ([Releasing to an Environment](releasing.md)):

```bash
# environments/production/.env
TICKETS_URL=https://api.example.org/tickets               # ${TICKETS_URL} for the tickets domain
TRANSCRIPTION_URL=https://api.example.org/transcription
```

### Change a relationship

Add `x-relationship` to a field, or change its `style`, with an overlay like
any other. What each style writes, and where, is in
[How the build writes a relationship](../conventions/extensions.md#how-the-build-writes-a-relationship).

### Change a shared type

A shared schema, such as the framework's `Name` in `defs/identity.yaml`, is
used through `$ref` by many schemas, so a change to it reaches all of them:

```yaml
extends: https://contracts.codeforamerica.org/core/defs/identity.yaml
actions:
  - target: $.$defs.Name.properties
    description: Add the name a person goes by
    update:
      preferredName:
        type: string
        description: The name the person goes by.
```

To stop using a shared type in one place, swap its `$ref` for a schema of
your own with `replace`; `update` would merge into the object and keep the
`$ref`.

### Add a role

The roles a set has are the values of `RoleType` in the framework's
`defs/enums.yaml`. Add your own so guards can name them
([Roles](../conventions/security.md#roles)):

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

## Write a target

Targets are a subset of JSONPath. Where a schema is in its file decides how
its path starts: in an OpenAPI document such as `tickets-openapi.yaml`, under
`$.components.schemas.`; in a file of shared schemas such as the framework's
`defs/enums.yaml`, where that file puts them, here `$.$defs.`.

```
$                                                    # the whole document: update merges its keys in
$.slaTypes[?(@.id == 'first_response')].duration     # a filter: the item whose id is first_response
[?(@.order == 1)]  [?(@.enabled == true)]            # filters match strings, numbers and booleans
$.machines[0]  $.steps[-1]                           # a position, counting from the end when negative;
                                                     # prefer a filter when items have ids, since positions change
$.rulesets.shippingQuote.outputs['quote.shipping']   # a quoted name, for a key with a dot or brackets in it:
$.rulesets.shippingQuote.outputs['parcels[].billableKg']   # a grouped fact, or a fact on each item of a list
```

Anything else, such as a wildcard (`[*]`), a slice (`[0:2]`) or a descendant
selector (`..`), is an error naming the target, so an overlay never silently
matches nothing.

One overlay can change several of a domain's files. Each action applies to
the file that has its path:

```yaml
x-domain: tickets   # needed when another domain's files have the same path
actions:
  - target: $.components.schemas.TicketWritable.properties.priority.enum   # the OpenAPI document
    description: Use our priorities
    replace: [normal, urgent]
  - target: $.slaTypes[?(@.id == 'first_response')].duration.amount      # the SLA types file
    description: Answer within two hours
    update: 2
  - target: $.metrics[?(@.id == 'reopen_rate')]                           # the metrics file
    description: We don't track reopened tickets
    remove: true
```

`$` adds a new top-level key, such as a second sign-in scheme:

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

### State machine targets

A state machine file has a top-level `machines` list; pick a machine by its
`object`, the resource it's for. A machine has `states`, `actions`, `emits`,
`on` and its own `guards` (named conditions its actions use); procedures and
guards every machine shares are top-level lists. See the
[behavioral contract DSL](../concepts/behavioral-contract-dsl.md) for what
each holds. A target must exist, so to add a list a machine or action doesn't
have yet, target the machine or action and `update` it with the list;
`update` adds to the list when it's there already.

```yaml
x-domain: tickets
actions:
  - target: $.machines[?(@.object == 'Ticket')].states
    description: Add an escalated state
    update:
      - id: escalated

  # The machine is the target, since actions and emits may not be there yet,
  # as in a machine blueprint-scaffold wrote
  - target: $.machines[?(@.object == 'Ticket')]
    description: Agents can escalate an open ticket, and say when they do
    update:
      actions:
        - id: escalate               # the build adds POST /tickets/{ticketId}/escalate
          description: Escalate the ticket.
          guards:
            - actors: [agent]        # a role; agent needs Add a role, or validation reports invalid-actor-role
          transition: {from: open, to: escalated}
          steps:
            - emit: escalated        # a short id from emits; the build expands it to tickets.ticket.escalated
      emits:
        - id: escalated
          description: The ticket was escalated.
      guards:                        # a named condition the machine's actions can use
        - id: ticketIsAssigned
          description: the ticket is assigned to someone
          condition: has(object.assigneeId)
      on:                            # an event subscription: give each new ticket a priority
        - type: tickets.ticket.created
          steps:
            - set: {field: priority, value: normal}

  - target: $.machines[?(@.object == 'Ticket')].actions[?(@.id == 'resolve')]
    description: Only an agent resolves an assigned ticket
    update:
      guards:
        - actors: [agent]                  # a caller with one of these roles may act
          conditions: [ticketIsAssigned]   # when each of these holds

  - target: $.procedures[?(@.id == 'assignToQueue')].steps   # a procedure the file declares
    description: Route by team
    replace:
      - set: {field: queueId, value: $teamQueue.id}
```

## Changing a package's blueprint.yaml

A set's overlay can change how a package it uses is configured, such as
replacing one of the package's generators with the set's own.

1. Name the package's `blueprint.yaml` with `extends`, by its path in the set:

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

1. List the set's own generator under `generators` in its `blueprint.yaml`
   ([Settings](contract-sets.md#settings)).
1. Build your project.

The build applies these overlays as it loads the set, before any generator
runs, so every generator and validator reads each package as the set has it.
Only the set's own overlays can do this: a package's overlay, or one a
generator returns, that extends a `blueprint.yaml` stops the build, since
generators would already have read it.

## Environment Overlays

An environment's overlay, in the same format, is applied at release rather
than at build, changes only how that environment's callers sign in, and is
kept apart from the set's overlays; see
[Releasing to an Environment](releasing.md#4-change-how-callers-sign-in). For
a value that differs by environment, write a `${NAME}` placeholder
([Release](../concepts/build-and-release.md#7-release)).

## Cross-Artifact Impact of Field Renames

An overlay that renames a field or changes enum values can break other
contracts that name them, such as a guard that reads a field that's gone, or
an annotation whose path no longer matches its schema. The build validates
after applying overlays and reports these
([Validation](../concepts/validation.md#other-contracts)). Where to look:

```
*-state-machine.yaml   CEL if: and condition: expressions, set: {field:} steps, context binding from: paths
*-compositions.yaml    bind: field names and fields: lists
*-annotations.yaml     dot-notation field paths, such as ticket.labels[]
*-sla-types.yaml       field names in CEL conditions (pauseWhen and the rest), read as object.FIELD
*-metrics.yaml         field names in CEL filter expressions, read as item.FIELD
```

For `status` fields and other enums whose values come from a state machine,
use [`x-enum-source`](../conventions/extensions.md#x-enum-source) instead of
an `enum`: the build fills in the state ids, so a renamed state reaches the
OpenAPI document without an overlay of its own.

## Troubleshooting

### Target Not Found or in Several Files

```
An overlay can't be applied:
  - Target $.components.schemas.TicketWritable.properties.building does not exist in any file of tickets (action: "Remove building")
  - Target $.info.description exists in 6 files (scenarios/tickets.arazzo.yaml, tickets-openapi.yaml, packages/@codeforamerica/blueprint-core/domains/platform/platform-events-openapi.yaml, ...). Name the domain the overlay changes with x-domain, or the one file with extends (action: "Describe the API")
```

No document has the path, or several do and the overlay doesn't say which.
Correct a path that doesn't exist. For one in several files, name the domain
with `x-domain`; when it's in more than one file of the domain, as
`$.info.description` is in both `tickets-openapi.yaml` and the domain's
scenario, name the file with `extends`
([Naming what an overlay changes](#naming-what-an-overlay-changes)).

### An Example No Longer Matches

```
The overlays leave examples that don't match their schemas. Change each example with an overlay too, so it uses values the set accepts:
  - TicketExample1 in tickets-openapi.yaml no longer matches its schema as the overlays change it: /priority: must be one of normal, urgent (changed by: We use two priorities)
```

An overlay changed a schema and an example in the same document still has a
value it no longer accepts. Examples are documentation: the API reference
shows them and Try it sends a request example, so fix the example in the same
overlay:

```yaml
- target: $.components.examples.TicketExample1.value.priority
  description: Use one of our priorities
  update: urgent
```

### Overlay Not Applied

Check that the file starts with `overlay: 1.0.0` and is in the folder
`--overlay` names, then build again.

### Validation Errors After Overlay

Each finding names its rule, the file and the path within it, such as an enum
value a guard uses that an overlay removed. Fix the overlay, or change the
other contract with an overlay too.

## References

- [OpenAPI Overlay Specification 1.0.0](https://github.com/OAI/Overlay-Specification):
  the file format, `extends`, `update` and `remove`
- [JSONPath, RFC 9535](https://www.rfc-editor.org/rfc/rfc9535): the syntax
  of `target`, of which overlays support a subset
