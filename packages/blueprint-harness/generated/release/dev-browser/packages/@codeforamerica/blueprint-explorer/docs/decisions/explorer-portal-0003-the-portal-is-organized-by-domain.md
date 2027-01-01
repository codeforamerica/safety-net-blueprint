---
description: "The portal is organized by domain, as API documentation is by API: a home page with a card for each domain, and each domain's own pages together under its name, showing only pages that have something in them"
status: accepted
---

# The portal is organized by domain

## Context and Problem Statement

The Explorer is the website the tools make from a contract set, the
contracts one system is built from. A set holds several
[domains](../../../blueprint-core/docs/concepts/domains.md), each a part of
the system with its own words, and each with its own APIs, events, state
machines, rules, data and scenarios. A site showing all of them can be
organized around the kinds of document, a page for all the APIs, another for
all the events, or around the domains, with everything about one domain
together. Which?

## Decision Drivers

- **People come for one domain.** Someone building against the system
  usually wants one domain, such as transcription, and everything about it:
  what it does, how to call it, what it sends, and an example of it working.
- **A domain stands on its own.** Shown apart from the rest, a domain can be
  read and tried without the rest of the system, and the other domains it
  calls or listens to are plain to see.
- **Follow how API documentation is laid out**, rather than inventing a
  layout.

## Considered Options

- **(A)** By kind of document. One page lists every API, another every
  event, another every state machine, each across all the domains. Finding
  everything about one domain means visiting each of them.
- **(B) ✓** By domain. The home page has a card for each domain, saying what
  it is. Each domain has an overview and its own pages, such as its guides,
  resources, rules, data dictionary and playground, together under its name
  in the menu. A page that would be empty for a domain isn't shown.

## Decision Outcome

Chosen option: B. Each domain's pages follow how an API's documentation is
laid out: an introduction, guides for its tasks, and its reference. A
domain's overview is its introduction, its scenarios are its guides, and its
resource pages are its reference.

A domain shows only the pages it has. An empty page gives a visitor nothing
to read or do, and only new contracts could fill it.

## More Information

From [the portal guide](../guides/explorer-portal.md).

- GOV.UK's [How to document APIs](https://www.gov.uk/guidance/how-to-document-apis)
  sets out an API's documentation as an introduction, a way to get started,
  task guides and the reference.
- [Backstage's system model](https://backstage.io/docs/features/software-catalog/system-model)
  groups systems that "form a bounded context" into a domain, and an
  entity's page shows only what applies to that kind of entity
  ([EntitySwitch](https://backstage.io/docs/plugins/integrating-plugin-into-software-catalog)).
