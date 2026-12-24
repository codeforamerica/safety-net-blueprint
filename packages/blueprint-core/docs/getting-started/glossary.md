---
description: "The words the docs use, each in a sentence or two, and how they relate."
weight: 20
---

# Glossary

The words the docs use, in alphabetical order. Each entry says when two words
mean the same thing, and what a term is part of or made of. For how it all
fits together, read [What is the blueprint?](what-is-the-blueprint.md) first.

## Action

A named request that moves a [resource](#resource) through its lifecycle,
such as resolving a ticket, beside creating, reading, updating and deleting
it. A [state machine](#state-machine) declares it, and it becomes a request
in the [API](#api).

## Adapter

Code that connects a system to an outside [service](#service) it doesn't
control, such as a vendor's, by translating between a [contract](#contract) and the
outside service's own interface. The rest of the system depends on the
contract, never on the outside service itself.

## Annotation

A note attached to part of a [contract](#contract), such as a note
explaining why a [field](#field) is needed. Annotations are kept in files of their own,
so the contracts they describe stay unchanged.

## API

A [service](#service)'s published interface, the only part of a service
others see from the outside, described by [contracts](#contract). It has two
halves: the requests the
service accepts and what it returns, such as the [resources](#resource) it
lets you read and change; and the [events](#event) it sends when something
happens, and those it listens for. Its requests are described in an
OpenAPI document, and its events in an AsyncAPI document.

## Build (a contract set)

Putting a [contract set](#contract-set) together: its own
[contracts](#contract) and its [packages'](#package), with its [overlays](#overlay) applied, checked as a whole:
[validators](#validator) run, and [generators](#generator) add files. A [release](#release) is made from a build.

## Composition

A [resource](#resource) made from several of a [domain](#domain)'s other resources,
so they can be read and changed as one. It's declared in a [contract](#contract) rather
than written as code.

## Context

The same as a [domain](#domain). The word comes from domain-driven design, a
method for dividing a system into parts.

## Contract

A file that says what one part of a system does: what requests it
accepts and what it returns, what [events](#event) it sends, the order things happen in,
who may do each thing, and how decisions are made. People can read contracts,
and tools check them. Each [domain](#domain) has its own contracts. [State machines](#state-machine) and
[rules](#rules) are two kinds of contract; others describe [APIs](#api), events and data.

## Contract set

The [contracts](#contract) that describe one system. It's made of one or
more [domains](#domain), whether written for it or taken from [packages](#package). It's what you
check, explore and try out.

## Convention

A rule for writing [contracts](#contract) so they fit together, such as how
to name things.

## Decision record

A short document recording one design decision: what was
decided, the options considered, and why. Also called an architecture decision
record, or ADR.

## Demo

A small app a [package](#package) provides to show what its [domains](#domain) do, which
works against the [mock server](#mock-server) or a real server. You try demos in the [Explorer](#explorer)'s [playground](#playground).

## Domain

A part of a system with one job, such as handling payments or
sending notifications. Each domain has its own [contracts](#contract), which describe its
[services](#service). Also called a [context](#context). A [contract set](#contract-set) is made of domains, and a [package](#package) holds one or more.

## Environment

One place a system runs, such as a developer's computer or a
test site, with its own server addresses and sign-in settings. Each
environment gets its own [release](#release).

## Event

A message a [service](#service) sends when something happens, such as a
ticket being closed. Others that listen for it react, without having asked.
Events are one half of a service's [API](#api), beside its requests.

## Explorer

The website the tools make from a [contract set](#contract-set). It documents
each [domain](#domain). [Scenarios](#scenario) and the [playground](#playground) come with a
[portal](#portal).

## Fact

A value a [ruleset](#ruleset) works out, from the information it's given or
from other facts. A ruleset's answer is one or more of its facts.

## Field

One named piece of data, such as a name or a date. A [resource](#resource) is
made of fields, and its [schema](#schema) lists them.

## Generator

A tool that adds files when a [contract set](#contract-set) is built, such as
documentation or code. The framework has some, and a [package](#package) can add its own.

## Metric

A measure worked out from a [domain](#domain)'s data, such as how many items
are waiting, declared in the domain's [contracts](#contract).

## Mock server

A stand-in server that answers as the [contracts](#contract) say, for
development and testing. It isn't meant to serve real users.

## Operation

One request an [API](#api) answers, such as creating a ticket, named by its
`operationId` (`createTicket`).

## Overlay

A small file that changes [contracts](#contract) that came from a [package](#package)
without editing them. It's applied on top when the [contract set](#contract-set) is built, so
your changes stay when the package is updated.

## Package

A way of sharing [domains](#domain) for others to use, as code libraries
are shared. It holds one or more domains. A package isn't a system by itself:
a [contract set](#contract-set) includes it. A package can also add [generators](#generator), [validators](#validator)
and [demos](#demo).

## Pattern

A proven way to solve a design problem that comes up again and
again, with when to use it and when not to. Where a [convention](#convention) says how to
write [contracts](#contract), a pattern says how to design the parts they describe.

## Platform

The [domain](#domain) the framework gives every [contract set](#contract-set):
the log of every [event](#event), the [registries](#registry) and the
[metrics](#metric). It has no business process of its own. See
[Platform](../concepts/platform.md).

## Playground

The part of the [Explorer](#explorer) where you try [packages'](#package) [demos](#demo).

## Portal

A version of the [Explorer](#explorer) a reader can switch between
[environments](#environment) in, each from its [release](#release). It adds
[scenarios](#scenario) to walk through and the [playground](#playground). See
[running the contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page).

## Registry

A kind of [contract](#contract): a named list of entries that other
contracts cite, such as the
sources a [ruleset](#ruleset) relies on.

## Release

A built [contract set](#contract-set) with one [environment](#environment)'s settings filled in,
such as its server addresses. Deploying the system is up to you.

## Resource

A kind of thing a [service](#service)'s [API](#api) lets you read and change, such as
an order or a message. It's made of [fields](#field).

## Routing

Settings that say, for one [environment](#environment), what answers each
[domain](#domain), API or [operation](#operation): the
[mock server](#mock-server), a [service](#service) at a URL, or code you
supply. See [Routing](../concepts/routing.md).

## Rules

The kind of [contract](#contract) that says how a [domain](#domain) makes decisions, also
called a rules contract. It holds one or more [rulesets](#ruleset).

## Ruleset

How one decision is made: the information it takes in, the [facts](#fact)
it works out from that information, and which facts are its answer. It's part
of a [rules contract](#rules), and it's written as facts, not as a list of separate
rules.

## Scenario

A sequence of steps toward a goal, such as requests and the
[events](#event) they cause, which shows how parts of a system work together and also
runs as a test. An [Explorer](#explorer) portal walks through them.

## Schema

A definition of what a piece of data contains: its [fields](#field) and the
kind of value each holds. A [resource](#resource)'s schema says what fields it has.

## Service

The implementation behind an [API](#api): the program that does part of a
system's work and answers requests from other parts. It can be built in any
language, and replaced by another that does what its API says.

## State machine

The kind of [contract](#contract) that says the steps a process goes
through and what moves it from one to the next.

## Step

One thing a [state machine](#state-machine) does when an [action](#action)
runs or an [event](#event) arrives, such as setting a [field](#field),
sending an event or calling an [operation](#operation). In a
[scenario](#scenario), a step is one request or event in the sequence.

## Timer

A request, from a [state machine](#state-machine), for an [event](#event) to
be sent at a later time, such as a deadline. See
[Timers](../concepts/timers.md).

## Validator

A check that runs on the [contracts](#contract) when a [contract set](#contract-set) is
built. The framework has its own, and a [package](#package) can add more.
