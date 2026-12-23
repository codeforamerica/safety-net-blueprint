---
description: "What a contract is, how contracts relate to the services that implement them, the kinds of contract, and how they connect."
---

# Contracts

Contracts are plain text files that say what one part of a system does.
People read it to understand the part, and tools check it. Each
[domain](domains.md), a part of a system with one job, such as handling
payments or sending notifications, has its own contracts. This page explains
what contracts describe, the kinds there are, and how they fit together.

## Contracts and services

A [service](../getting-started/glossary.md#service) is the implementation that
does part of a system's work. Its API is its contract:
its published interface, the only part of it others see from the outside. An
API has two halves:

- **Requests:** what the service accepts and what it returns. Someone asks,
  and the service answers, such as reading a ticket or resolving it.
- **[Events](inter-domain-communication.md):** the messages the service sends
  when something happens, such as "ticket resolved", and the ones it listens
  for. The service announces what happened, and anyone listening reacts,
  without having asked.

Requests are how others ask a service for something; events are how a service
tells others what happened. The service doesn't know who reacts to its events,
so a new listener can be added without changing the service. The two halves are written in two standard
formats made for them: [OpenAPI](https://spec.openapis.org/oas/latest.html)
for requests, and [AsyncAPI](https://www.asyncapi.com/docs/reference/specification/latest),
its counterpart for events. The service behind the API can be built in any
language, and replaced by another that does what the API says.

Other contracts describe what requests and events alone don't: the steps a
process goes through, who may act, and how decisions are made. Together, a
domain's contracts say what it does, without saying how it's built.

## The kinds of contract

- **[APIs](api-architecture.md)** describe a service's requests and its
  [events](inter-domain-communication.md), as above, and define its
  [resources](../getting-started/glossary.md#resource): the kinds of thing it
  lets you read and change, such as a support ticket or a payment.
- **[State machines](behavioral-contract-dsl.md)** say the states a resource
  moves through, such as a ticket going from open to resolved,
  [who may act](identity-access.md) on it, and what happens to it when someone
  acts on it or an event arrives.
- **[Rules](rules-contracts.md)** say how a domain makes a decision, such as
  whether a payment needs review, worked out from the information it's given.
- **[Compositions](resource-composition.md)** bring several resources together
  so they can be read and changed as one, such as a ticket with its messages.
- **[Scenarios](scenarios.md)** are sequences of steps toward a goal, such as
  opening a ticket and seeing it assigned, which also run as tests.
- **[Annotations](contract-metadata.md)** are notes on a domain's fields,
  requests, events and states, such as why a field is needed, kept in files of their
  own.

There are others, such as [registries](../getting-started/glossary.md#registry),
named lists of entries that other contracts cite, and
[metrics](platform.md#metric), measures worked out from a
domain's data. [Contract kinds](../guides/contract-types.md) covers how to add
a kind of your own.

## How contracts connect

Contracts refer to each other rather than repeating each other:

- A state machine acts on a resource that an API defines. Each thing someone
  can do to the resource, such as resolving a ticket, becomes a request in
  that API.
- A ruleset, one decision in a rules contract, is called from a step in a
  state machine, or through a request of its own in an API.
- A composition is made from resources that APIs define.
- Each resource an API defines sends an event when it's created, updated or
  deleted, and a state machine adds the others it declares, such as "ticket
  resolved".
- A scenario's steps make requests and wait for events that the APIs
  describe.
- An annotation names the field, request or state it's about.

Because each reference points at something another contract declares, the
tools can check that the contracts agree. A state machine calling a ruleset
its domain doesn't have, or a scenario step calling a request that doesn't
exist, fails the checks.

## What the tools do with them

The tools check a [contract set](../guides/contract-sets.md), the contracts
that describe one system, and [build](build-and-release.md) it, adding what
the contracts imply, such as the requests and events that come from a state
machine.
From the build they make the
[Explorer](../../../blueprint-explorer/docs/concepts/explorer.md), a website
that documents each domain and walks through its scenarios. And the
[mock server](../../../blueprint-mock-server/docs/mock-server.md) answers requests
and sends events as the contracts say, so you can try them out before the real services exist. The
mock server is for development and testing; it isn't meant to serve real
users.

## Writing them

The [conventions](../conventions/README.md) are the rules for writing
contracts so they fit together, such as how to name things and shape
requests. Contracts use widely used formats where those fit, and the
[standards](../conventions/standards.md) convention says which. The
[patterns](../patterns/README.md) are common ways to design the parts the
contracts describe, each with when to use it and when not to.
