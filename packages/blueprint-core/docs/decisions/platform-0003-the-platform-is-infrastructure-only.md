---
description: "Anything with business meaning is a context in a package of its own, which a set depends on"
status: accepted
---

# The platform is infrastructure only

## Context and Problem Statement

Some contracts every set could use have business
meaning — transcripts, suggestions, and later the calls that extract facts from
them — so where those contracts live decides both their names and what a set is
made to carry.

## Decision Drivers

- A transcript or a suggestion has business meaning, a lifecycle and its own
  decisions; the event log and registries have none.
- One name should have one meaning. Transcripts and a set's notices are both
  about communicating, but they're different models with words of their own,
  so one domain name for both would give that name two meanings.
- A domain's name is in every path and event type. Salesforce managed packages
  and ServiceNow scoped applications fix the namespace whoever publishes them
  chooses, so a tool built against one customer's works against another's.
- A domain named for what it holds can repeat itself in names. Naming its
  resources plainly within it keeps that small: a transcription session is
  `Session` in `transcription`, so its events are `transcription.session.*`.

## Considered Options

- **(A)** Everything the framework provides lives on the platform, with the
  optional parts switched on one by one. One name, but an optional part's
  paths would change if it moved, and a set extending a business area such as
  data exchange would find its half under another name.
- **(B)** The framework holds them in business domains, and each set lists the
  parts it wants. The framework would then hold domains' models, and a set
  would choose them in a way of their own, apart from the packages it uses.
- **(C) ✓** The platform holds only infrastructure, and always comes along.
  Everything with business meaning is a context in a package of its own, such
  as `@codeforamerica/contracts-transcription`, whose name its package fixes.
  A set includes one by depending on its package, the one way it includes any
  context, and adds to it, or changes it with overlays, as it does any other.

## Decision Outcome

Chosen option: C.

What a context leaves for whoever uses it to fill, such as what a
transcript records, is a registry its package ships empty; a set, or any
package it uses, adds entries.

## More Information

From [platform](../concepts/platform.md).
