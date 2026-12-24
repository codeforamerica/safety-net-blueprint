---
description: "The recognized software patterns behind each of the blueprint's design ideas, with citations."
---

# Architecture Patterns

For architects and technical leaders who want the recognized software
patterns behind each of the blueprint's design ideas, with citations.
[Architecture Philosophy](architecture-philosophy.md) gives the plain-language
reasoning behind each idea; this document doesn't repeat it, and names how
each is carried out.

## Why this document exists

Knowing which pattern carries out each idea lets a reader predict how an
unfamiliar part of the system is likely to work before reading its own doc.

## Patterns by design philosophy

### 1. Contract-first / spec-first design

*Why this matters:* see [Architecture Philosophy §1](architecture-philosophy.md#1-contract-first--spec-first-design).

**Patterns used:**

- **Finite state machines, in statechart vocabulary.** A resource's
  lifecycle is declared as a fixed set of states and the transitions between
  them, each allowed only when its conditions hold, the same thing a state
  diagram shows. The blueprint's [state machines](behavioral-contract-dsl.md)
  borrow statecharts' words, such as guards and named transitions, but not
  their nested or parallel states: a record is in one state at a time. What
  happens is attached, as steps, to the action or the reaction to an event
  that moves the record.
  Without this, lifecycle logic is scattered across whatever code paths check
  or set the state, with no single place listing every valid transition, and
  whoever inherits the system reconstructs it by tracing execution instead of
  reading a spec. *Reference:* [statecharts.dev](https://statecharts.dev/); [Gang of Four, "State"](https://en.wikipedia.org/wiki/State_pattern).
- **Rules Engine** (declarative business rules, the same category as a
  commercial Business Rules Management System, or BRMS). Decision logic, such
  as routing, priority, or whether a payment needs review, is written as a
  [ruleset](rules-contracts.md) that an evaluator works out with no side
  effects of its own, instead of conditions buried in application code.
  Without this, changing a rule means a developer finds the right place in the
  code and releases new code, and reviewing the change means reading the code
  and inferring the effect. When the rule is data, comparing the old and new
  rule *is* comparing the decision logic. *Reference:* [Fowler, "Rules Engine"](https://martinfowler.com/bliki/RulesEngine.html); [OMG DMN spec](https://www.omg.org/spec/DMN/).
- **Orchestration.** Answers a different question from Rules Engine: not
  *what* the outcome should be, but *what sequence of actions carries it
  out*. One domain's contract sequences a series of calls, including calls to
  other domains, to carry out one operation. The calling domain controls the
  order and the outcome throughout, and the domain being called stays
  generic, with no knowledge of who is calling or why. Declaring the sequence
  in the contract, not hand-coding it inside an adapter, keeps the
  coordination reviewable and changeable with an overlay like any other
  contract. Without this, the same coordination is either duplicated in every
  caller that needs it, or hidden inside an adapter where nobody reading the
  contract can see it. *Reference:* [Fowler and Lewis, "Microservices"](https://martinfowler.com/articles/microservices.html).
- **API Composition.** A client that needs data from more than one resource
  gets one response instead of querying each and combining the results
  itself, with fields brought together one way for a staff dashboard and
  another for a customer-facing view. The [composition](resource-composition.md),
  its shape and the resources it draws from, is declared in a contract like
  every other resource shape, so whoever builds the service that produces it
  works from that shape instead of inventing it. Without this, either the
  client combines several calls itself, or the composition logic is buried in
  whichever service happens to need it, invisible to anyone reading the
  contract. *Reference:* [microservices.io, "API Composition"](https://microservices.io/patterns/data/api-composition.html).

### 2. Domain-Driven Design

*Why this matters:* see [Architecture Philosophy §2](architecture-philosophy.md#2-domain-driven-design).

**Patterns used:**

- **Bounded Contexts** (see [Architecture Philosophy §2](architecture-philosophy.md#2-domain-driven-design)
  for the "account" example). Domain-Driven Design structures software around
  explicit models of the business, in the vocabulary its experts use. One of
  its core tools is the bounded context: a boundary within which a term has
  exactly one meaning, and can mean something else outside it, on purpose.
  Without this, one shared entity strains to mean both things at once, a
  change meant for one meaning can break the other, and extending either
  domain's model means checking the other's assumptions first. *Reference:* [Evans, *Domain-Driven Design*](https://www.domainlanguage.com/ddd/); [Fowler, "Bounded Context"](https://martinfowler.com/bliki/BoundedContext.html).
- **Database per Service** (domain-oriented data ownership). Nothing in the
  contracts lets one domain reach another domain's storage: every access goes
  through the owning domain's published API. The storage a domain's
  implementation uses is its own choice; the contract only constrains how
  *other* domains reach it. Without this, a shared database becomes a hidden
  dependency of every domain, and can never be replaced or restructured
  without coordinating every domain that queries it. *Reference:* [microservices.io, "Database per Service"](https://microservices.io/patterns/data/database-per-service.html).
- **Data as a Product** (a Data Mesh principle; Data Mesh applies
  domain-oriented ownership to data, as Database per Service does to
  services). Database per Service only guarantees *who* can reach a domain's
  data: nobody but that domain, directly. It says nothing about whether what
  the domain publishes is any good: a domain can satisfy it while exposing an
  API that is painful to use, narrow, undocumented, or not built with its
  consumers' needs in mind, such as reporting. In the blueprint, every domain
  publishes the same kinds of interface: list and search requests on each
  resource, an event for every change, described in AsyncAPI, and
  documentation the [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md)
  generates from the contracts, all following the
  [conventions](../conventions/README.md). Without this, other domains
  route around a bad API instead of building against it, recreating the
  coupling to internal details that Database per Service exists to prevent,
  coupling that costs as much to undo the next time the domain's vendor
  changes. *Reference:* [Dehghani, "Data Mesh Principles"](https://martinfowler.com/articles/data-mesh-principles.html).

### 3. Adapters (Ports & Adapters / Hexagonal Architecture)

*Why this matters:* see [Architecture Philosophy §3](architecture-philosophy.md#3-adapters-ports--adapters--hexagonal-architecture).

**Patterns used:**

- **Anti-corruption layer.** Answers a different question from Ports &
  Adapters: not what depends on the vendor, but what shape the data crossing
  the boundary takes. Ports & Adapters only guarantees that nothing outside
  the adapter depends on the vendor; a fully swappable adapter can still hand
  back a response full of the vendor's field names and quirks. An
  anti-corruption layer closes that gap: the adapter translates the vendor's
  concepts into the system's own model, not just relays them under another
  name. Without it, the vendor's quirks are adopted wholesale, and everything
  downstream keeps them after the vendor is gone. The same discipline runs
  the other way: a domain's internal structure must not leak into the
  vendor's side of the contract either. The [Adapter Pattern](adapters.md#metadata-passthrough)
  doc gives the rule this produces. *Reference:* [Evans, *Domain-Driven Design*](https://www.domainlanguage.com/ddd/) (the pattern's origin); [Microsoft Azure Architecture Center summary](https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer).

### 4. Event-Driven Architecture

*Why this matters:* see [Architecture Philosophy §4](architecture-philosophy.md#4-event-driven-architecture).

**Patterns used:**

- **Choreography.** A domain announces that its own state changed by sending
  an event, with no particular consumer in mind; every other domain that
  cares subscribes and decides how to react, with no central coordinator.
  That's what makes it possible to add a new kind of consumer later, such as
  an audit trail or a new report, without the sending domain changing or
  knowing the consumer exists. It's distinct from Orchestration (§1), which
  is the right choice when a domain needs a result back to continue its own
  operation; choreography is for the opposite case, where the sender needs
  nothing back and shouldn't know who's listening. Without this, adding a
  reaction to an existing event means changing the sending domain to call the
  new consumer, so its change surface grows with every consumer, and a
  central coordinator becomes one place that has to know every domain's
  reactions, bringing back the coupling this removes. *Reference:* [Fowler, "What do you mean by Event-Driven?"](https://martinfowler.com/articles/201701-event-driven.html); [Fowler and Lewis, "Microservices"](https://martinfowler.com/articles/microservices.html).
- **CQRS (Command Query Responsibility Segregation).** Writes and reads use
  separate models. The write model is the authoritative record the domain
  owns; a view optimized for reading is built separately, often by another
  domain, rather than each domain stretching its write model to serve every
  reader. The mechanism is the same as Choreography: a consumer subscribes to
  events and builds its own read model. The [audit trail](../patterns/audit-trail.md)
  is the clearest case: it's assembled from every domain's events, without
  any domain keeping its own audit store. Without this, every new read need,
  such as a new report or a combined view, is met by adding to the original
  domain's write model, tying its internal structure to a growing list of
  outside needs. *Reference:* [Fowler, "CQRS"](https://martinfowler.com/bliki/CQRS.html); [Young, "CQRS Documents"](https://cqrs.files.wordpress.com/2010/11/cqrs_documents.pdf).

### 5. Overlay-based customization

*Why this matters:* see [Architecture Philosophy §5](architecture-philosophy.md#5-overlay-based-customization).

**Patterns used:**

- **OpenAPI Overlay Specification** (a standard, not an architecture pattern
  like the others here). An overlay is a separate file of actions, each
  naming a place in a contract with a JSONPath `target` and saying what to
  update or remove there. The [build](build-and-release.md#2-apply-overlays)
  applies them to the unchanged base, so a change sits on top of the base
  rather than editing it. The blueprint applies overlays to every kind of
  contract, state machines and rules included, not only OpenAPI documents.
  Without this, upgrading the base means re-merging every team's edits by
  hand, and the copies drift apart over time. The result is checked with the
  same validation as the base, not a separate or looser pass; without that,
  an overlay could produce something broken, such as a reference to
  something that no longer exists or data that doesn't match its schema,
  that nobody catches until the system is live. *Reference:* [OpenAPI Overlay Specification 1.0.0](https://spec.openapis.org/overlay/v1.0.0.html); [Kubernetes Kustomize overlays](https://kubectl.docs.kubernetes.io/references/kustomize/) (same technique, different subject).

### 6. Prefer established over novel

*Why this matters:* see [Architecture Philosophy §6](architecture-philosophy.md#6-prefer-established-over-novel).

**Patterns used:**

- **OpenAPI.** The standard format for describing HTTP APIs: endpoints,
  request and response shapes, validation rules. It's machine-readable enough
  to drive mock servers, client libraries and documentation. Without it, a
  custom format would need its own tooling built from scratch: no code
  generators, no validators, no developers who already read it. *Reference:* [OpenAPI Specification](https://spec.openapis.org/oas/latest.html).
- **CloudEvents / AsyncAPI.** CloudEvents standardizes the envelope every
  event is wrapped in (type, source, time, data), so any tool built for
  CloudEvents works without changes; AsyncAPI documents event contracts as
  OpenAPI documents request contracts. Without them, a custom event envelope
  means every consumer has to learn this project's format instead of one an
  event-driven system already understands. *Reference:* [CloudEvents](https://cloudevents.io/); [AsyncAPI](https://www.asyncapi.com/).
- **JSON Schema.** A resource's shape is described in JSON Schema, not a
  custom validation language, so any JSON Schema validator can check a request
  or an overlay's result. *Reference:* [JSON Schema](https://json-schema.org/).
- **CEL (Common Expression Language).** Conditions are written in CEL rather
  than a purpose-built expression language: state machine guards and step
  conditions, derived facts in rulesets, SLA type conditions, metric filters
  and composition filters. CEL is already used by Kubernetes and other
  infrastructure projects, with parsers and evaluators available off the
  shelf. Without it, everything that evaluates a condition, the mock server,
  a production service or a future tool, needs its own interpreter for a
  format that exists nowhere else. *Reference:* [CEL (Common Expression Language)](https://cel.dev/).

### 7. DRY (Don't Repeat Yourself)

*Why this matters:* see [Architecture Philosophy §7](architecture-philosophy.md#7-dry-dont-repeat-yourself).

**Patterns used:**

- **Schema composition by reference** (JSON Schema `$ref` / OpenAPI
  Components). A shared concept, such as a status enum, a paginated list
  shape or a common identifier type, is defined once in a shared component
  and referred to from every contract that needs it, rather than copied into
  each. A change updates one definition and reaches every reference; two
  copies can't disagree, because there is only one. *Reference:* [JSON Schema `$ref`](https://json-schema.org/understanding-json-schema/structuring); [OpenAPI Components](https://spec.openapis.org/oas/latest.html#components-object).
- **Overlays** (covered in §5, listed here for
  completeness). A team's changes are targeted actions against an unchanged
  base: each overlay says only what it changes, not a full copy of the base.
  This is DRY applied to customization: an update to the base reaches every
  system that uses it, rather than each folding it into its own diverging
  copy.

### 8. Build once, release per environment

*Why this matters:* see [Architecture Philosophy §8](architecture-philosophy.md#8-build-once-release-per-environment).

**Patterns used:**

- **Build, release, run** (the Twelve-Factor App). The contracts are built
  once, the same for every environment, and each environment's
  [release](build-and-release.md#7-release) adds only its config: its
  addresses, from an env file, how its callers sign in, and its routing. The
  tools that run the contracts take a release. Without this, each
  environment would have its own build, and what was tested wouldn't be what
  runs. *Reference:* [The Twelve-Factor App: Build, release, run](https://12factor.net/build-release-run).
- **An overlay folder per environment** (Kustomize). Each environment is a
  folder holding what differs for it, applied on top of the one build, as
  Kustomize keeps an overlay per environment over a shared base. Without it,
  an environment's differences would be edits to the contracts themselves.
  *Reference:* [Kustomize overlays](https://kubectl.docs.kubernetes.io/references/kustomize/glossary/#overlay).

## Where to go deeper

| Document | Covers |
|---|---|
| [Architecture Philosophy](architecture-philosophy.md) | The plain-language reasoning behind each idea above |
| [Contract-Driven Architecture](contract-driven-architecture.md) | Which contracts a domain needs, and how they make its parts replaceable |
| [Adapter Pattern](adapters.md) | The adapter contract, including the metadata passthrough that keeps the system's internal identifiers out of vendor contracts |
| [Browser-to-Vendor Stream](browser-vendor-stream.md) | A live stream from the browser to a vendor, with a session in the page and an adapter for each vendor, and when to use it |
| [Patterns](../patterns/README.md) | Each pattern's rules, with when to use it and when not to |
| [Build and Release](build-and-release.md) | How overlays are applied, relationships resolved, and each environment released |
| [Domains](domains.md) | Domain boundaries, and how domains reach each other |
| [Inter-Domain Communication](inter-domain-communication.md) | Commands vs. domain events, CloudEvents envelope, event versioning |
