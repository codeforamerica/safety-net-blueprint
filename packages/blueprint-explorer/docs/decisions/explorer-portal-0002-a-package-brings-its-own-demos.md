---
description: "A package shows a working piece of itself in the portal through demos it exports; the portal gives each one an element to draw in and what an app takes from where it's deployed, and knows nothing else about it"
status: accepted
---

# A package brings its own demos

## Context and Problem Statement

A package is a set of contracts someone publishes for others to use, such as
the transcription package's. A contract set is the contracts one system is
built from, usually drawing on several packages. The Explorer is the website
the tools make from a contract set; a portal is that site with the system
running in the page, so visitors can try it.

A [demo](../../../blueprint-core/docs/getting-started/glossary.md#demo) is a
small working app that uses a package's contracts, such as a conversation
being transcribed as it's spoken. It shows what the contracts are for in a way
reference pages can't. The package knows what its demo should do; the
Explorer is the same for every contract set and can't know every package's
UI. How does a package put a working demo in a portal it doesn't own?

## Decision Drivers

- **The portal stays domain-neutral.** The Explorer can't name transcription
  or any other package, and a new package mustn't need a change to it.
- **A demo is an app.** It should call the contracts as any app does, so it
  works the same against the mock in the page or a real server, and shows how
  to build against them.
- **It shares the page.** A demo's calls go to the mock running in the
  page, in the environment picked in the header, and each call that changes
  something shows in the page's Activity log.
- **No framework is imposed.** A package can write its demo with whatever it
  likes.

## Considered Options

- **(A)** The Explorer has each demo in its own code. Every package's UI
  becomes the Explorer's, and adding a package means changing the Explorer.
- **(B)** A demo is a separate page, linked or shown in an iframe. It's well
  isolated, but it can't share the page's mock or its Activity log, and needs to
  be served on its own.
- **(C)** A demo is a web component, a custom element the page places. It's
  neutral about frameworks, but an element takes its inputs as attributes or
  properties, and there's no agreed way to hand it `fetch` and the APIs.
- **(D)** A demo is a component in one framework, such as React or Lit. Every
  package would have to use that framework.
- **(E) ✓** The package exports its demos, under `./demos`, each with a
  `mount(element, given)` function. The Explorer finds them among the packages
  the set uses, shows them on a playground page for the package's domain, and
  calls `mount` with an element to draw in and what an app takes from where
  it's deployed: `fetch`, the address of each domain's API (`apis`), the
  set's `contracts`, and the set's `settings` for the package.

## Decision Outcome

Chosen option: E. The package owns its demo and the Explorer only hosts it,
so the Explorer stays the same for every set. The demo is given what any app
gets from its deployment, so it's written as an app, not as a page of the
Explorer, and it runs the same against a real server. It can use any
framework, or none.

Leaving the page ends its demos, so `mount` returns nothing.

## More Information

From [the portal guide](../guides/explorer-portal.md).

The shape is [single-spa's parcels](https://single-spa.js.org/docs/parcels-overview/):
"a framework agnostic component" that the host mounts into a DOM element it
chooses, passing it what it needs as props. A package listing its examples in
one module follows [Storybook's Component Story Format](https://github.com/ComponentDriven/csf),
"an open standard for component examples based on JavaScript ES6 modules".

What's ours is what a demo is given: the same things an app takes from where
it's deployed, so a demo shows how to build against the contracts.
