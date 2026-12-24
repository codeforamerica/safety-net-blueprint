---
description: "What the Explorer is, what you find in it, and which parts run the contracts in the page."
---

# The Explorer

The Explorer is the website the tools make from a
[contract set](../../../blueprint-core/docs/guides/contract-sets.md): one
system's contracts, shown so people can read them and find their way around
them, and, in a portal, try them out. A portal is the site put together with
a [release](../../../blueprint-core/docs/getting-started/glossary.md#release) for each [environment](../../../blueprint-core/docs/getting-started/glossary.md#environment)
(each place the system runs), so the contracts run in the page (see
[Running the contracts in the page](#running-the-contracts-in-the-page)). It's made each time the set is
[built](../../../blueprint-core/docs/concepts/build-and-release.md), once the
build passes its checks, so it always matches the contracts. You don't write
it; the tools write it from what the contracts already say.

## Each domain

The home page is a map of the system's
[domains](../../../blueprint-core/docs/concepts/domains.md): every domain, and
the calls and [events](../../../blueprint-core/docs/concepts/inter-domain-communication.md)
that pass between them. Use it to see how the system is divided and which parts
depend on which. A system with only one domain opens on that domain instead.

Each domain has its own pages, under a row of tabs. Its overview says what the
domain is, lists its APIs and the scenarios that show them working, names the
domains it exchanges calls and events with, and lists the files it's made
from. The other tabs show one kind of contract each, where the domain has it:

- **APIs:** each request the domain's [services](../../../blueprint-core/docs/concepts/contracts.md#contracts-and-services)
  accept, with its parameters, what it returns, and code samples for calling
  it, one using the [generated client](../../../blueprint-cli/docs/api-clients.md).
- **Data dictionary:** each field the domain's data holds, with its type and
  any notes about it.
- **Events:** the messages the domain sends, what each one carries, and which
  domains listen for it.
- **State machines:** the steps each of the domain's processes goes through,
  and what moves it from one to the next
  ([state machines](../../../blueprint-core/docs/concepts/behavioral-contract-dsl.md)).
- **Rules:** how each of the domain's decisions is made, drawn as a graph
  ([rules](../../../blueprint-core/docs/concepts/rules-contracts.md)).
- **Annotations:** notes attached to the domain's contracts
  ([annotations](../../../blueprint-core/docs/concepts/contract-metadata.md)).
- **Registries:** named lists of entries the contracts cite
  ([registries](../../../blueprint-core/docs/getting-started/glossary.md#registry)).
- **Scenarios, Playground and Docs:** the domain's scenarios, its package's
  demos, and its own doc, described below.

## Across domains

The tabs across the top of every page cover all the domains at once. Domains
opens the map. APIs, Data dictionary, Events and Registries each list what
every domain has of that kind, so you can look something up without knowing
which domain it belongs to, or see every listener for an event in one place. A
system with one domain has no Domains, APIs, Data dictionary or Events tab
across the top: its domain's own tabs show the same.

**Scenarios** walks through the [scenarios](../../../blueprint-core/docs/concepts/scenarios.md):
examples of the system's parts working together, one step at a time. Use them
to see what the contracts do in a real sequence of requests and events, not
just what each request does alone.

**Playground** is where you try the
[demos](../../../blueprint-core/docs/getting-started/glossary.md#demo) the set's
[packages](../../../blueprint-core/docs/guides/contract-packages.md) offer:
small apps that show what a package's domains do as someone would use them.

**Docs** collects the docs of every package in the set, grouped by section.
A domain's own doc, the one its package
[names for it](../../../blueprint-core/docs/guides/contract-packages.md#a-domains-design-docs),
is listed under a Domains heading and opens from that domain's Docs tab.

## Running the contracts in the page

The site a build makes is documentation alone. A portal is that site put
together with a [release](../../../blueprint-core/docs/concepts/build-and-release.md#7-release) for each
[environment](../../../blueprint-core/docs/getting-started/glossary.md#environment), which adds the parts that run the contracts: Scenarios, the
playground, and a Try it switch. On an API page, Try it turns each request into
a form you can fill in and send; on a rules page, you can change a decision's
inputs and see it worked out in the page. In a portal, the
[mock server](../../../blueprint-mock-server/docs/mock-server.md) runs inside
the page and answers each request as the contracts say, starting from sample
data. An Activity log shows each request you sent, its response, and the
events it set off. Reloading the page starts again from the sample data.

This is for development and for trying the contracts out. The mock in the page
isn't the real system and isn't meant to serve real users.

## Your own Explorer

A project gets an Explorer by adding the Explorer package to its contract set;
every build then includes the site. In the set's [settings](../../../blueprint-core/docs/guides/contract-sets.md#settings), the project names
the site, gives it its own logo, colors and pages, chooses which annotations
to show, and leaves out sections it doesn't need. Each environment can also
put a notice across the top of every page, such as "Fictional data only." [Explorer Settings](../guides/explorer-settings.md) has every setting, and
[Explorer Portal](../guides/explorer-portal.md) the commands that put a portal
together.
