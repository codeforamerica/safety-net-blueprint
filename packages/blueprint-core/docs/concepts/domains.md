---
description: "What a domain is, why a system is divided into domains, and how domains are declared, reach each other, and are shared."
---

# Domains

A domain is a part of a system with one job and its own words, such as
handling payments or sending notifications. Domain-driven design, a method for
dividing a system into parts, calls it a bounded context, or a context for
short; the docs use both words. This page explains what a domain is, how its
[contracts](contracts.md) say which domain they belong to,
and how domains work together.

## Why divide a system

Inside a domain, each word has one meaning. Where a word changes meaning, you've
crossed into another domain: "account" can mean a login in one domain and a
bank account in another. Giving each meaning its own domain keeps the words in
each set of contracts exact.

Other domains reach a domain only through its contracts, never through how
it's built. So a domain can be understood on its
own, replaced by another that does what its contracts
say, and used in more than one system.

## A domain's contracts

Each domain has its own contracts. The main kinds are:

- **[APIs](api-architecture.md):** each of the domain's
  [services](contracts.md#contracts-and-services)' published interface, in two
  halves: the requests it accepts and what it returns, such as creating an
  order or reading a payment; and the [events](inter-domain-communication.md)
  it sends when something happens, such as an order being placed, and those it
  listens for.
- **[State machines](behavioral-contract-dsl.md):** the steps a process goes
  through, such as an order moving from placed to shipped, and what moves it
  from one to the next.
- **[Rules](rules-contracts.md):** how the domain makes a decision, such as
  whether a payment needs review.

A domain can have others, such as [compositions](resource-composition.md),
which assemble several of its
[resources](../getting-started/glossary.md#resource) into one, and
[registries](../getting-started/glossary.md#registry): lists of named entries
that other contracts cite. [Contract kinds](../guides/contract-types.md) covers
these and how to add a kind of your own.

## Saying which domain a file belongs to

Every contract file that belongs to a domain names it. A domain is never
worked out from a folder or a file name. A system's domains are the ones its
API, events and rules files name, and a file naming a domain none of them name
fails the tools' checks, so a misspelled name is caught. Shared building
blocks, such as common [schemas](../getting-started/glossary.md#schema), name
no domain. [How Contract Files Make Up a Domain](../conventions/contract-files.md)
has the rules.

## How domains reach each other

One domain reaches another only through the other's published contracts. It
does so in one of these ways:

- **Asking for something:** it calls the other domain's API when it needs an
  answer to go on, such as orders asking payments to charge a card.
- **Announcing what happened:** it sends an event, such as "order placed", and
  any domain that subscribes to it reacts. The sender doesn't know who reacts.
- **Reading data:** it reads what the other domain publishes, never its
  storage, and translates it into its own words where they differ.

[Inter-Domain Communication](inter-domain-communication.md) explains when to
use each, and [Cross-domain communication](../patterns/cross-domain-communication.md)
gives the rules for these and the other ways, such as asking for something
whose answer takes longer than a request.

## Packages and contract sets

A [package](../guides/contract-packages.md) shares domains for others to use,
the way code libraries are shared. One package can hold several domains, and
one domain can span files and packages; its contracts are found by the domain
they name, wherever they are.

A [contract set](../guides/contract-sets.md) describes one system. It's made
of domains: those written for it, and those it takes from packages. The tools
also bring the framework's own domain, the [platform](platform.md), into
every set. To change a
domain that came from a package, use an [overlay](../guides/overlay-guide.md)
that names the domain, rather than editing the package's files.

## Finding a system's domains

Look for the parts of the work that have one job, and for the places where a
word changes meaning; those are the edges between domains. To describe your
first one, see
[Getting Started: Building a New Domain](../getting-started/new-domain-builders.md).
