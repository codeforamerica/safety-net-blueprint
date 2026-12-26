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

The home page has a card for each of the system's
[domains](../../../blueprint-core/docs/concepts/domains.md), saying what it
is. Every page has one menu down the left: the site's own pages, then each
domain, then what covers all of them. Clicking a domain's name in the menu
folds its pages open or closed; the domain you're in starts open, and the page you're on has its own
items, such as an API's operations, under it. A line of breadcrumbs at the top
of each page leads back to the home page.

A domain's overview says what the domain is, from the first paragraph of its
doc, with a card for each of its other pages. It then names the domains it
exchanges calls and
[events](../../../blueprint-core/docs/concepts/inter-domain-communication.md)
with, and shows how it depends on them. Its other pages, in the menu under its
name:

- **Guides:** the domain's
  [scenarios](../../../blueprint-core/docs/concepts/scenarios.md), each a page
  that plays it a step at a time (see [Scenarios](#across-domains) below).
- **Reference:** a page for each of the domain's resources, its
  [registries](../../../blueprint-core/docs/getting-started/glossary.md#registry),
  its data dictionary and its rules:
  - A resource's page has each request its
    [services](../../../blueprint-core/docs/concepts/contracts.md#contracts-and-services)
    accept, with its parameters, what it returns, and code samples for calling
    it, one using the
    [generated client](../../../blueprint-cli/docs/api-clients.md); what each
    of its actions does, step by step, and the states it moves the record
    between ([state machines](../../../blueprint-core/docs/concepts/behavioral-contract-dsl.md));
    the events it sends and receives; its fields; and the
    [annotations](../../../blueprint-core/docs/concepts/contract-metadata.md)
    on each.
  - A registry's page lists its entries, what each means, and what uses them.
  - The data dictionary has each field the domain's data holds, with its type
    and any notes about it.
  - A rules page shows how one of the domain's decisions is made, drawn as a
    graph ([rules](../../../blueprint-core/docs/concepts/rules-contracts.md)).
- **Playground** and **Docs**, described below.

## Across domains

With more than one domain, the menu's All domains group lists APIs, Events,
Scenarios, Playground and Data dictionary across every domain, so
you can look something up without knowing which domain it belongs to, or see
every listener for an event in one place. With one domain, its own pages show
the same.

The framework's own domain, the platform, holds the event log, timers and
registries every domain uses. It isn't one of the system's domains, so its
card on the home page and its place in the menu come after theirs.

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
is listed under a Domains heading and is that domain's Docs page in the menu.

## Running the contracts in the page

The site a build makes is documentation alone. A portal is that site put
together with a [release](../../../blueprint-core/docs/concepts/build-and-release.md#7-release) for each
[environment](../../../blueprint-core/docs/getting-started/glossary.md#environment), which adds the parts that run the contracts: Scenarios, the
playground, and Try it. On a resource's page, each request has a form beside
its docs, ready to fill in and send; on a rules page, a Try it switch lets you
change a decision's inputs and see it worked out in the page. In a portal, the
[mock server](../../../blueprint-mock-server/docs/mock-server.md) runs inside
the page and answers each request as the contracts say, starting from sample
data. When a request sets off events, a link beside its answer opens the
Activity log at it, with each request sent, its response and the events it set
off. Reloading the page starts again from the sample data.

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
