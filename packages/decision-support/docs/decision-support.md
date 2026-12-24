---
description: "Suggestions put in front of a person to help them act on a record, and their decision on each."
---

# Decision Support Domain

## Overview

The Decision Support domain holds what is put in front of a person to help them
act on a record — a value to fill in, a question to ask, a risk to look into —
and that person's decision on it. A suggestion can come from an assistant, a
rule or another person; nothing in it is specific to AI, or to any one kind of
record. It looks at one record at the moment of acting: reporting across
records stays with each domain's metrics.

It's a package of its own, `@codeforamerica/contracts-decision-support`, and a
contract set includes it by depending on it ([Decision 1](decisions/decision-support-0001-a-package-of-its-own.md)).

## What happens when something is suggested

1. Something proposes a change or points something out — an assistant listening
   to a conversation, a rule noticing missing information, a colleague. It says
   what it is about and where it came from.
2. The proposal is checked as it arrives: a proposed change is one the
   contracts allow, in the shape they require, and a category it names must be
   one the set declares. One already open, or already turned down, is
   rejected with `409`.
3. The person deciding sees it beside its evidence — the lines of the
   conversation, the document — and decides.
4. Accepting a proposed change makes the change, as that person, under the same
   rules as making it by hand. They can correct it first.
5. If the change cannot be made — the person may not make it, or the record no
   longer allows it — the failure is recorded in an event and they can try
   again until the suggestion expires.
6. A suggestion that no longer applies is closed by whatever created it: a
   conversation ending closes the suggestions made during it. One nobody
   decides expires after a day.

## Entity model

### Suggestion

One thing put in front of a person, and their decision on it.

- **Kind** — `operation`, which proposes a change, naming the operation that
  makes it and its arguments, or `informing`, which points something out. An
  `operation` suggestion needs no subject: the operation says what it is, and
  its arguments which record it changes. See [Decision 2](decisions/decision-support-0002-two-kinds-a-proposed-operation-or-information.md).
- **Subject** — for an `informing` suggestion, the record it is about, and
  optionally the field within it. The kinds of record are entries of the
  `suggestion-subjects`
  [registry](../../blueprint-core/docs/getting-started/glossary.md#registry),
  a named list the contracts cite, which whoever uses decision support adds
  to: each names a resource, checked to exist, or is outside the contracts.
- **Category and message** — what kind of thing it points out or proposes, and,
  for an `informing` suggestion, what it says in words of its own: a category,
  a message, or both; an `operation` suggestion may have a category too. A
  rule's suggestion has only a category, whose description is what a person
  reads; a model's usually adds a message about the conversation. One with no
  category is something no category covers yet.
- **Author** — what proposed it: `authorType` and `authorId`, such as the
  conversation whose state machine proposed it, or an assistant's session. The
  kinds are entries of the `suggestion-authors` registry, added to the same
  way, such as an assistant's session, outside the contracts. Set when it's
  proposed.
- **Confidence** — the probability its source gives that it's right, from a
  source whose scores are measured, such as a document-reading service. Not
  from a language model, whose own estimate is text it generated. For display
  and review; nothing in the lifecycle reads it.
- **Evidence** — references to where it came from: lines of a transcript, a
  document, a data match. See
  [Decision 6](decisions/decision-support-0006-evidence-refers-it-does-not-quote.md).
- **Metadata** — context from the domain that proposed it, such as the
  conversation it was proposed during, so everything proposed during that can
  be listed together. Decision support keeps it and returns it unchanged
  ([context passthrough](../../blueprint-core/docs/patterns/context-passthrough.md)).
- **What was performed** — the call as it was accepted, when the person changed
  it first.
- **What identifies it**, for rejecting the same one again: the call, for an
  `operation` suggestion; otherwise the subject and the category, or the message when
  there's no category. See
  [Decision 7](decisions/decision-support-0007-the-same-suggestion-is-not-proposed-twice.md).
- **Dismissal reason**, and when it **expires**.

The event for each change of state says who made the call that caused it, and
when. That isn't always the author: a system can create a suggestion an
assistant proposed.

### Category

A kind of thing a suggestion points out or proposes, declared by the domain it
belongs to — "a name that doesn't match", "an order with no payment". Categories
are registry entries, so a contract set, or any package it uses, adds its own
with a file naming this package's `suggestion-categories-schema.yaml`, which
extends the registry schema: each entry has a description and the kind of
record it's about, its `subjectType`. A suggestion with a subject and a
category is about that kind of record, or it's rejected with `409`: the
suggestions state machine reads the category's entry from the registry, as
`platform/registry/decision-support/suggestion-categories`. This package
declares none. A narrow category makes a dismissal specific: after one
suggestion is dismissed, another with the same category about the same field
of the same record is rejected with `409`, however it is worded.

A model can find something no category covers. It proposes it with a message
and no category, rather than in the wrong one; it cannot add a category, since
categories are defined only in the contracts. Uncategorized suggestions are
listed with `q=kind:informing -category:*` (the
[search syntax](../../blueprint-core/docs/conventions/resources.md#search-syntax)), and one that keeps appearing
becomes a category by a change to the registry.

## Suggestion lifecycle

| State | Description |
|---|---|
| Proposed | Waiting for a person to decide. |
| Accepted | A person said yes, and for an `operation` suggestion, the change was made. Terminal. |
| Refused | A person said yes, and the change could not be made. Waiting for a retry. |
| Dismissed | A person said no, with a reason. Terminal. |
| Expired | It no longer applies. Terminal. |

Accepting an `operation` suggestion whose call fails moves it to refused, and the
`refused` event carries the call and the error; accepting again tries again,
until it expires. A suggestion's history, failures included, is its events:
`GET /platform/events?subject={id}`. A refused suggestion
can still be dismissed. For an `informing` suggestion, accepting means the person
took it up.

A person can correct an `operation` suggestion before accepting it by sending the call
with the accept: it must name the same operation, and accepting makes that call
instead, keeping it as what was performed. A call naming another operation, or
any call sent to accept an `informing` suggestion, is rejected with `409`. A patch
is corrected by its values only: the same changes, to the same paths, in the
same order, with each `test` as proposed, since it records what was read.

## Domain events

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `decision-support.suggestion.created` | Something needs a person's decision; proposing is creating it | Proposing | The decider's screen |
| `decision-support.suggestion.accepted` | A person said yes; for an `operation` suggestion, the change was made, and the change's own events name this one as their cause | Accepting | Audit; whatever proposed it |
| `decision-support.suggestion.refused` | A person said yes and the change could not be made; carries the call and the error | A failed accept | The decider's screen; anything that can route it to someone who may make it |
| `decision-support.suggestion.dismissed` | A person said no | Dismissing | Audit; whatever proposed it, to learn from |
| `decision-support.suggestion.expired` | It no longer applies | Expiring, or its timer | The decider's screen; whatever assigns work, for a refused one nobody retried |

## Contract artifacts

In this package's `contracts/`.

| Artifact | File |
|---|---|
| API — suggestions | `decision-support-suggestions-openapi.yaml` |
| Lifecycle | `decision-support-suggestions-state-machine.yaml` |
| Events | Generated by the build beside the API, from the API and the state machine |
| A call to an operation | `OperationCall`, in `blueprint-core/base-contracts/defs/operations.yaml` |
| Categories | A `suggestion-categories` registry, following this package's `suggestion-categories-schema.yaml`, in files of the `decision-support` domain from any package |
| Kinds of record | The `suggestion-subjects`, `suggestion-authors` and `suggestion-evidence-sources` registries, following core's `record-kinds-schema.yaml`, likewise |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [A package of its own](decisions/decision-support-0001-a-package-of-its-own.md) | Not on platform, not in any one domain, not in the framework |
| 2 | [Two kinds: a proposed operation, or information](decisions/decision-support-0002-two-kinds-a-proposed-operation-or-information.md) | A change names its operation, and a change to data is a JSON Patch to an editable composition; anything else has a category |
| 3 | [One suggestion is one change](decisions/decision-support-0003-one-suggestion-is-one-change.md) | Changes that depend on each other go together, in one patch; the rest are separate |
| 4 | [Accepting performs the change as the person who accepts](decisions/decision-support-0004-accepting-performs-the-change-as-the-person-who.md) | The same permissions and rules as making it by hand |
| 5 | [A failed accept is recorded and can be retried](decisions/decision-support-0005-a-failed-accept-is-recorded-and-can-be.md) | Refused, and retried by a person until it expires |
| 6 | [Evidence refers, it does not quote](decisions/decision-support-0006-evidence-refers-it-does-not-quote.md) | Nothing sensitive copied out of its source |
| 7 | [The same suggestion is not proposed twice](decisions/decision-support-0007-the-same-suggestion-is-not-proposed-twice.md) | The call, with a patch's new ids in order; or the subject and category |
| 8 | [Whatever gives suggestions their context creates and closes them](decisions/decision-support-0008-whatever-gives-suggestions-their-context-creates-and-closes.md) | Its state machine evaluates the rules, creates the suggestions, and expires them; anything left expires after a day |

## From flags to suggestions

A flag is a [rules](../../blueprint-core/docs/concepts/rules-contracts.md)
output that lists the records worth a person's look. The state machine of the
record that gives the suggestions their context evaluates the ruleset, binds
each flag by name, and proposes a suggestion for each flagged record. For
example, a support conversation might flag the customer's overdue tickets and
the ones they've contacted about before:

```yaml
# An example: a support conversation's state machine
procedures:
  - id: suggestFlags
    steps:
      - evaluate: conversationFlags
        inputs: { customerId: $object.customerId }
        bind:
          overdue: flagged.ticketOverdue
          repeated: flagged.repeatedContact
      - forEach: { in: $overdue, as: id }
        do:
          - call: proposeFlag
            with: { category: ticket-overdue, id: $id }
      - forEach: { in: $repeated, as: id }
        do:
          - call: proposeFlag
            with: { category: repeated-contact, id: $id }

  - id: proposeFlag
    parameters: [category, id]
    steps:
      - call:
          operationId: createSuggestion
          requestBody:
            payload:
              kind: informing
              category: $params.category
              subjectType: ticket
              subjectId: $params.id
              authorType: conversation
              authorId: $object.id
        catch: { do: [] }           # already open, or dismissed: nothing to do
```

- **It proposes through the operation**, so the API's checks apply as they
  would to a person proposing it: one already open, or dismissed, is rejected
  with `409`, which `catch` ignores. It proposes as the system, the
  default, so it isn't held to the roles of whoever started the conversation.
- **Each suggestion is proposed in a procedure of its own**, because a failed
  call ends the procedure it is in: one already open stops only its own
  proposal, not the rest of the list.
- **Bind each flag by name**, as above, rather than binding the whole result: a
  flag in a group, such as `flagged.ticketOverdue`, has a dot in its name,
  which a `$result.name` lookup would split.
- **Evaluating again as the record changes** proposes nothing new for a flag
  still open, and nothing for one a person dismissed.
- **A flag that knows the fix**, such as the priority a ticket should have,
  can propose the change itself, as an `operation` suggestion that names the
  operation and its arguments.
- **The harness's interview**, in the blueprint's test contract set
  (`blueprint-harness/packages/intake/contracts/intake-state-machine.yaml`),
  does all of this with its `interviewFlags` ruleset. It also reads the
  ruleset's inputs from records with a call's `bind:`, proposes a change for a
  flag that knows the corrected value, expires a suggestion whose flag
  cleared, and expires what's left open when the interview completes.

## Customization

| Element | Reason | Decision |
|---|---|---|
| Accepting performs the change as the person who accepts | A suggestion could otherwise do what that person may not | [Decision 4](decisions/decision-support-0004-accepting-performs-the-change-as-the-person-who.md) |
| Every failed accept is recorded | A yes would otherwise be lost silently | [Decision 5](decisions/decision-support-0005-a-failed-accept-is-recorded-and-can-be.md) |
| Evidence refers to its source | A copy escapes the source's access rules | [Decision 6](decisions/decision-support-0006-evidence-refers-it-does-not-quote.md) |

### Including suggestions

A contract set includes suggestions by depending on this package. It, or any
package it uses, adds the kinds of record suggestions name, as entries of the
registries the package leaves empty: what a suggestion is about
(`suggestion-subjects`, required), what proposed it (`suggestion-authors`), and
what its evidence cites (`suggestion-evidence-sources`), each naming a resource
or outside the contracts. The package's README lists them.

### Who may decide

Accepting and dismissing are guarded like any transition; an overlay can narrow
who may.

### Categories

A contract set or package adds categories with a registry file of its own in the
`decision-support` domain, naming `suggestion-categories-schema.yaml` or a
schema that extends it, with each entry's `subjectType`.

### When a suggestion expires

At its `expiresAt`: a day after it was proposed, unless it says otherwise. The
state machine sets the default (`$now+P1D`), so an overlay changes it by
replacing that value. Creating a suggestion asks the scheduler for a timer at
its `expiresAt`, and accepting, dismissing or expiring it cancels the timer; a
refused suggestion is still open, so its timer keeps running. A timer that
arrives after the suggestion was decided does nothing.

## Out of scope

- **Producing suggestions** — assistants, rules and extraction services propose
  them; see the [analysis pattern](patterns/analysis.md) for a model or a
  vendor's service.
- **Reporting** — across records, from each domain's metrics.
- **The decision itself** — the person's, under the rules of the domain that
  owns the record; a suggestion only helps them make it.

## Capability coverage

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Suggestions a person accepts or dismisses | CDS Hooks cards and their suggestions | built |
| Recording acceptance and override with a reason | CDS Hooks feedback | built — each decision's event, and a dismissal's reason |
| Not repeating a suggestion open or dismissed | — | built |

## References

- [HL7 CDS Hooks](https://cds-hooks.hl7.org/)
- [Platform](../../blueprint-core/docs/concepts/platform.md)
- [Transcription](../../transcription/docs/transcription.md) — transcripts, which suggestions can cite as evidence
