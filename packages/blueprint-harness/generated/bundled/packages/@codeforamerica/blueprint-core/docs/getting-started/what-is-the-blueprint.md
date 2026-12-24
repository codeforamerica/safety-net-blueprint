---
description: "What the blueprint is, the problem it solves, and how its parts fit together."
weight: 10
---

# What is the blueprint?

The blueprint is a framework for describing what a software system does, in
files called [contracts](../concepts/contracts.md). Its tools check the contracts, make a website for
exploring them, and provide a stand-in server, so you can try them out before
the real system exists.

## The problem

A system is many parts that work together: user interfaces, the
[services](../concepts/contracts.md#contracts-and-services) behind them, the logic that makes decisions, the [outside services](../concepts/adapters.md) it relies
on. Usually each part is built to fit how the other parts happen to work. When
one part changes or is replaced, the others break. And what the system is
supposed to do is written down only in its code, where few people can read it.

## The idea: describe the system first

**[Contracts](../concepts/contracts.md)** are files that say what each part of a system does: what
requests it accepts and what it returns, the [events](../concepts/inter-domain-communication.md) it sends when
something happens and the ones it listens for, the order things happen in,
[who may do each thing](../concepts/identity-access.md), and
how decisions are made. People can read them, and tools check them.

Each part is then built to match the contracts, not the other parts. Any part
can be replaced by another that does what the contracts say, and a part can
be built before the parts it relies on exist.

Contracts are plain text files. They use widely used formats where those fit:
[OpenAPI](https://spec.openapis.org/oas/latest.html) for the requests a
service accepts, [AsyncAPI](https://www.asyncapi.com/docs/reference/specification/latest)
for the events it sends, [JSON Schema](https://json-schema.org/) for the shape
of its data, and [Arazzo](https://spec.openapis.org/arazzo/latest.html) for a
series of requests. The blueprint adds a few kinds of its own for what those
don't cover, such as **[state machines](../concepts/behavioral-contract-dsl.md)**, which say the steps a process goes through and
what moves it from one to the next, and **[rules](../concepts/rules-contracts.md)**, which say how a decision is
made.

## The pieces

- **[Kinds of contract](../concepts/contracts.md#the-kinds-of-contract) and conventions.** The framework defines the kinds of
  contract, and the [conventions](../conventions/README.md): rules for writing
  contracts so they fit together. A package can add a kind of its own, called
  a [contract type](../guides/contract-types.md).
- **[Domains](../concepts/domains.md).** A system is divided into domains: parts that each have one job,
  such as handling payments or sending notifications. Each domain has its own
  contracts, which describe its services: what they accept, return and send.
  User interfaces, and the adapters to outside services, are built against
  them.
- **[Packages](../guides/contract-packages.md)** hold domains for others to use, the way code libraries are
  shared.
- **A [contract set](../guides/contract-sets.md)** describes one system: the domains it's made of, whether
  written for it or taken from packages. It's what you check, explore and try
  out.
- **[Overlays](../guides/overlay-guide.md)** change contracts that came from a package without editing them:
  small files that say what to change, applied on top. Your changes stay when
  the package is updated.
- **The [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md)** is the website the tools make from a contract set. It
  documents each domain. A [portal](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page), a version of the site a reader can switch
  between environments in, each from its [release](../concepts/build-and-release.md), adds [scenarios](../concepts/scenarios.md) to walk through, examples of the system's
  parts working together a step at a time, and a playground to try demos in.
- **The [mock server](../../../blueprint-mock-server/docs/mock-server.md)** is the stand-in. It answers as the contracts say, for
  development and testing; it isn't meant to serve real users.

## What you can do with it

- **Describe a system of your own:** a system is made of domains, so you start
  by describing one. See
  [Getting Started: Building a New Domain](new-domain-builders.md).
- **Use domains others have written:** add their packages to your contract
  set, and change them with overlays. See
  [Contract Packages](../guides/contract-packages.md) and the
  [Overlay Guide](../guides/overlay-guide.md).
- **Try the contracts out:** walk through the scenarios in an Explorer portal, or
  build user interfaces and tests against the mock server.
- **Build the real system:** each part is built to match the contracts, in
  whatever language and on whatever platform its team chooses. The tools can
  [generate code](../../../blueprint-cli/docs/api-clients.md) for calling the system's services, and with the mock server, a user
  interface can be built without waiting for the real services.

## Where to go next

- The [Glossary](glossary.md) explains each word the docs use, and how
  the words relate.
- [Concepts](../concepts/README.md) explains how the blueprint works and why
  it's built the way it is.
- [Guides](../guides/README.md) show how to do one task at a time.
- [Conventions](../conventions/README.md) are the rules for writing
  contracts.
