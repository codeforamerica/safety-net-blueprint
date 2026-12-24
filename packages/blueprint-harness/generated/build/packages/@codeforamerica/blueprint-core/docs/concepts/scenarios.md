---
description: "What a scenario is, what it's for, how it's organized, and how the Explorer walks through it."
---

# Scenarios

A scenario is a sequence of steps toward a goal, such as opening a support
ticket and seeing it assigned to someone. Its steps are the requests made to
the system's [services](contracts.md#contracts-and-services) and the
[events](inter-domain-communication.md) those requests cause. A scenario is a
[contract](contracts.md) file like any other: plain text that people can
read and tools check.

## The format

Scenarios are written in [Arazzo](https://spec.openapis.org/arazzo/latest.html),
the OpenAPI Initiative's standard format for describing a sequence of API
calls. Each step names a request or event that the system's other contracts
describe, what it sends, what counts as success, and which values it passes
on to later steps, such as the id of the ticket it just opened. Because each
step points at the contracts, a scenario that calls something the contracts
don't have fails the tools' checks.

## What it's for

A scenario shows how the parts of a system work together. A single contract
says what one part does; a scenario shows the parts in order, toward something
a person wants done. It can use services from
[packages](../guides/contract-packages.md) too, so one scenario can show
several packages working together.

The same file is also a test. Each step says what a correct answer looks like,
so running the scenario checks each step against what the scenario expects.
You can run a scenario against the
[mock server](../../../blueprint-mock-server/docs/mock-server.md#scenarios),
the stand-in server for development and testing, or against a real
implementation with any tool that runs Arazzo. A scenario that tells the mock
server how to answer for a part that doesn't exist yet runs against the mock
server only.

## The main path and other situations

A scenario is divided into workflows: named stages, such as opening a ticket,
assigning it, and closing it. The workflows that go from start to finish in
the usual way are the main path, each one picking up from the one before. A
failed step stops its workflow, since later steps would act on what it didn't
produce.

Beside the main path, a scenario can show other situations: a request that is
rejected, a ticket that's reopened, a connection that drops. Each of these is
a workflow of its own that starts from scratch, running the main path's first
stage before its own steps, so it can run by itself. A step that is expected
to be rejected is still written as a step, and checks for the rejection, so
the scenario shows what the system refuses as well as what it does.

## Who acts in each step

A scenario lists who takes part, called its actors, with a name and a sentence
on what each does. An actor can be a person, such as a customer or a member of
staff, or a part of the system, such as a service or an
[outside service](adapters.md). Each step names the actors involved in the
order they act, starting with the one who starts the step: a customer opens a
ticket, then the ticket service records it. A step that only checks what
happened names no one.

## Walking through it in the Explorer

When the [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md)
[runs the contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page),
it has a Scenarios page that runs each scenario a step at a time, against a
mock server running in the page. For each step it shows who acts, the request and
the answer, and the points to notice in it; names in those points link to where
the contracts declare them. You walk the main path first, then each other
situation, and can run any of them on its own.

Each [domain](domains.md) also gets a Scenarios tab listing the scenarios that
call its services, and the domain's overview page links to each one.

## Writing one

The [contract file conventions](../conventions/contract-files.md#scenarios)
say when to write a scenario and how to organize it. The
[extensions](../conventions/extensions.md#x-actors) convention describes the
fields for actors and the other parts of a scenario, and the
[mock server guide](../../../blueprint-mock-server/docs/mock-server.md#scenarios)
covers what its runner supports and how to run a scenario from code.
