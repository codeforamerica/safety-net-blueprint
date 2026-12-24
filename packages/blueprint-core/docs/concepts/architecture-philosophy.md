---
description: "The few ideas behind every design choice in the blueprint, and why it relies on each."
---

# Architecture Philosophy

For anyone evaluating or adopting the blueprint who wants to understand why
it's built the way it is.

## Why this document exists

Concept docs and [decision records](../getting-started/glossary.md#decision-record)
explain *what* was decided, in the detail engineers need to build against
them. This document explains the handful of ideas that recur across all of
them: what each means in practice, and why the blueprint relies on it.

Most of these ideas answer one pressure: a system has to stay workable for
years. New consumers and integrations have to be added without undoing what
already works; vendors have to be replaceable without rewriting the logic that
depended on them; the system has to stay understandable as the people
responsible for it change; contracts have to be testable before any real
implementation exists; and a complete record of every change has to be
recoverable. Each idea below answers part of that from a different angle.

## Design philosophies

### 1. Contract-first / spec-first design

**Why:** A [contract](contracts.md) says what an implementation needs to do,
completely: what a resource looks like, how it moves through its lifecycle,
and what a decision is supposed to produce. That completeness means work
doesn't have to wait on a real system. A vendor can build from the contract
without back-and-forth over what's required. A [mock server](../../../blueprint-mock-server/docs/mock-server.md)
answers from the same contracts, so developers and testers start right away,
against realistic behavior. A coding agent can write an implementation from
the contract, because the contract already says what the code needs to do.
The same completeness lets the requirement outlast whoever is building
against it: rules and processes change as the organization's policies do,
and staff, contracts and vendors change too. Whoever picks up the work next
builds from the same complete answer, not a guess worked out from someone
else's code.

**In practice:** A resource's shape; its lifecycle, the fixed set of states it
can be in and what allows it to move from one to the next; the logic that
makes a decision, such as whether a payment needs review; how a multi-step
process runs; and how data from more than one resource is brought together
for one need. All of it is written down and agreed before anyone builds it,
not written afterward to describe what the code happened to do.

*Reference:* [OpenAPI-first / design-first API development](https://swagger.io/resources/articles/adopting-an-api-first-approach/).

### 2. Domain-Driven Design

**Why:** A system isn't one undifferentiated thing. Taking orders, collecting
payments and sending notifications are different areas of work, each with
its own people, rules and vocabulary. Organizing the system around those
areas, in the words the people who run each one already use, makes it
something they can recognize and reason about, not only developers. It also
keeps the system coherent as it grows: each area stays a self-contained piece
with a clear job, instead of every new feature going into one tangled whole
where nothing can change without touching everything else.

**In practice:** A system is divided into [domains](domains.md) that follow how
the work is organized, each owning its own data and rules, so a change in one
doesn't ripple unpredictably into another. Drawing the boundaries carefully
means the same word can mean two things in two domains, on purpose:
"account" can be a login in one domain and a bank account in another, and
that's safe because each domain is self-contained. Nothing in the contracts
lets one domain reach into another's storage. Every access goes through the
owning domain's published API, and that API has to be one other domains can
build against, not only a wall.

*Reference:* [Evans, *Domain-Driven Design*](https://www.domainlanguage.com/ddd/); [Fowler, "Bounded Context"](https://martinfowler.com/bliki/BoundedContext.html).

### 3. Adapters (Ports & Adapters / Hexagonal Architecture)

**Why:** An organization picks a workflow product, a platform or a database at
one point in time, then lives with that choice for years, while what made it
the right choice can change: pricing, the vendor's plans, support quality,
even whether the vendor is still in business. If business logic calls the
vendor directly, leaving gets harder every year, until a change leaves the
organization no real way to act. The goal: swap the vendor, not the logic
that depends on it.

**In practice:** The core logic never talks to a vendor directly. A separate,
replaceable [adapter](adapters.md) does the translation, so the vendor's
quirks and terms stay on the vendor's side of the line. The adapter has to
translate the vendor's concepts into the system's own model, not relay them
under another name; otherwise the vendor's quirks are adopted wholesale, and
everything downstream keeps them even after the vendor is gone.

*Reference:* [Cockburn, "Hexagonal Architecture"](https://alistair.cockburn.us/hexagonal-architecture/); [Evans, *Domain-Driven Design*](https://www.domainlanguage.com/ddd/) (anti-corruption layer).

### 4. Event-Driven Architecture

**Why:** New consumers of what a domain produces show up throughout a
system's life: a new report, a new downstream process, an integration nobody
anticipated. One matters more than most: decisions have to be reviewable after
the fact, who changed what and when, for audits and reviews, on a timeline
nobody can predict when the domain is first built. If adding a consumer means
changing the domain that produces the information, the code that has to
change grows with every consumer, and "what happened" gets tangled with "what
to do about it".

**In practice:** A domain announces that something happened, as an
[event](inter-domain-communication.md), with no particular consumer in mind;
anything that cares subscribes and decides how to react, with no central
coordinator. A record of every change across the system can be built this
way, by listening to what every domain already announces, rather than asking
each domain to report to an audit system. The same mechanism lets any new
consumer be added later without the domain that sent the event changing, or
even knowing the consumer exists.

*Reference:* [Fowler, "What do you mean by Event-Driven?"](https://martinfowler.com/articles/201701-event-driven.html)

### 5. Overlay-based customization

**Why:** A team that uses a [package](../guides/contract-packages.md) starts
with domains someone else has already written, with resources, state machines
and rules it doesn't have to invent. It still needs to fit them to its own
needs, and the package keeps changing after it does. If the team customizes by
editing the package's files, every update has to be re-applied by hand on top
of every change the team made, and the two versions drift further apart each
time.

**In practice:** A team's changes are an [overlay](../guides/overlay-guide.md):
a separate file of targeted changes, applied on top of the unchanged package
by the [build](build-and-release.md). Upgrading the package means applying the
same overlay again, not redoing every edit. The result is checked the same way
the package itself is, so a change can't quietly produce something broken
that nobody notices until the system is live.

*Reference:* [OpenAPI Overlay Specification](https://spec.openapis.org/overlay/v1.0.0.html); [Kubernetes Kustomize overlays](https://kubectl.docs.kubernetes.io/references/kustomize/) (same technique, different subject).

### 6. Prefer established over novel

**Why:** Every custom solution carries costs an established one doesn't: no
existing tooling, no developers who already know it, no outside evidence that
it works at scale, and no promise it will be maintained beyond the team that
built it. The lock-in risk the blueprint protects teams from with their
vendors applies one layer up, to the formats, patterns and approaches the
blueprint itself is built from. An established standard or widely adopted
pattern already has tooling, documentation, prior art, and people who have
met its failure modes. A novel approach has none of that until someone builds
it, and the cost of that gap falls on whoever adopts the blueprint.

This applies to every kind of decision: file formats, architectural patterns,
integration approaches, security protocols and tooling. The question to ask
before designing something custom isn't "could I build this?" but "does
something that solves this already exist and have traction?"

**In practice:** Contract formats use open standards with established tooling:
OpenAPI for APIs, CloudEvents and AsyncAPI for events, JSON Schema for
validation, the OpenAPI Overlay Specification for overlays, and Arazzo for
[scenarios](scenarios.md). Where no standard covers a need exactly, the
blueprint uses the most widely adopted general-purpose option rather than
inventing one, such as CEL for expressions. The same goes for architectural
patterns: hexagonal architecture, domain-driven design, event-driven
choreography and statecharts are recognized patterns with documented
trade-offs. The [standards](../conventions/standards.md) convention lists
which standard to use for what.

*Reference:* [OpenAPI Specification](https://spec.openapis.org/oas/latest.html); [CloudEvents](https://cloudevents.io/); [AsyncAPI](https://www.asyncapi.com/); [JSON Schema](https://json-schema.org/); [CEL (Common Expression Language)](https://cel.dev/).

### 7. DRY (Don't Repeat Yourself)

**Why:** The same piece of knowledge, such as what a ticket looks like, what
states it can be in, or what amount sends a payment to review, is referred to
from many places: the API schema, the state machine, the rules, the overlay
that changes it for one system. If each place carries its own copy, the copies
will eventually disagree. A field is added in one place and missed in
another; an enum value is renamed in one definition but not in the five
places it was copied; a rule changes in one consumer but not the others. The
problem isn't the repetition itself: it's that several copies are several
sources of truth, and when they drift nothing says which is right. In a
system where the contracts are meant to be the authority, silent drift between
them defeats the point.

**In practice:** Every shared concept is defined once and referred to
everywhere it's needed, never redefined in a second place that can diverge. A
team's changes are an overlay on one base, not a copy of the base with its
own history. A decision is written once as a ruleset and evaluated wherever
its answer matters, not restated in each consumer. So a change, such as a new
status or a different threshold, is made in one place and reaches everything
that refers to it.

*Reference:* Hunt & Thomas, [*The Pragmatic Programmer*](https://pragprog.com/titles/tpp20/the-pragmatic-programmer-20th-anniversary-edition/) ("Don't Repeat Yourself").

### 8. Build once, release per environment

**Why:** The same contracts run in several places: a developer's machine, a
test environment, production. What differs between them is small and
specific: each one's addresses, how callers sign in, and where its
[routing](routing.md) sends calls. If every environment had
its own build, the contracts could quietly differ from one environment to the
next, and what was tested wouldn't be what runs. Keeping the build the same
everywhere, and adding only what differs per environment, means a release for
production holds exactly the contracts that were tested, plus production's
own settings.

**In practice:** A [contract set](../guides/contract-sets.md) is built once,
the same for every environment: its packages' contracts and its own put
together, its overlays applied, and validated. Each environment is a folder of
its own, with its values, its sign-in overlay and its routing. Releasing the
build for an environment applies only those, and writes a release that holds
everything that environment needs, so the mock server and the other tools
that run the contracts take a release and nothing else. Your own services are
built to the same contracts, and get their environment's settings however
they're deployed. Nothing that differs by environment goes in the build. See
[Release](build-and-release.md#7-release).

*Reference:* [The Twelve-Factor App: Build, release, run](https://12factor.net/build-release-run); [Kustomize overlays](https://kubectl.docs.kubernetes.io/references/kustomize/glossary/#overlay), one folder per environment.

## Where to go deeper

For the specific software patterns used to realize these ideas, see
[Architecture Patterns](architecture-patterns.md).
