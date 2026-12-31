---
description: "How to name and organize contract files, packages and package docs, so files from the framework, packages and a contract set sit side by side."
---

# Contract Files, Packages and Docs

A contract set is a folder of files. These rules let files from the
framework, the packages a set uses and the set itself sit side by side
without anyone editing anyone else's.

## Contract files

### Standalone and additive

Every file is a complete document of its type, and a set is all of its files together.

Rationale:

Adding a file adds what it declares; nothing has to be edited to make
room for it. A domain can span several documents of one type — a
framework file beside a set's own, an API beside its adapter's API —
and each stays readable on its own.

### Found by type

A file's type comes from its content or its suffix, as the table below lists. Folders are for organizing only.

The framework reads a file's type, in this order, from:

1. its `$schema`: one of the framework's schemas below, by its URL under `https://contracts.codeforamerica.org/core/schemas/`; any other schema named by URL makes the file `custom` ([Own contract type](#own-contract-type)), and a json-schema.org meta-schema makes it `schema`
2. its version field: `openapi`, `asyncapi`, `arazzo` or `overlay`
3. its file name's suffix
4. its shape: a file of named objects and nothing else is `components`

Give every file the suffix of its type, even when its content already says it, so a reader knows a file's type from its name.

| Type | What it is | Suffix | Schema |
| --- | --- | --- | --- |
| `openapi` | An API: its endpoints and the resources they read and change | `-openapi.yaml` | OpenAPI 3.1 |
| `asyncapi` | The events a domain sends and receives | `-asyncapi.yaml` | AsyncAPI 3.0 |
| `arazzo` | A scenario: API calls in order toward a goal | `.arazzo.yaml` | Arazzo 1.1 |
| `state-machine` | A resource's states, and what it does when acted on or when an event arrives | `-state-machine.yaml` | `state-machine-schema.yaml` |
| `rules` | Decisions a domain makes, worked out from what it's given | `-rules.yaml` | `rules-schema.yaml` |
| `rules-examples` | Example inputs for a domain's rules | `-rules-examples.yaml` | `rules-examples-schema.yaml` |
| `graph` | A domain's rules compiled for tools to run; the build writes it | `-graph.yaml` | `graph-schema.yaml` |
| `compositions` | Views that bring several resources together | `-compositions.yaml` | `compositions-schema.yaml` |
| `annotations` | Notes on a domain's fields, operations and states | `-annotations.yaml` | `annotations-schema.yaml` |
| `registry` | A named list of entries other contracts cite | `-registry-TYPE.yaml` by [naming](naming.md#registry-types); typed by its schema | `registry-schema.yaml` |
| `sla-types` | Deadlines a domain's work must meet | `-sla-types.yaml` | `sla-types-schema.yaml` |
| `metrics` | Measures worked out from a domain's resources | `-metrics.yaml` | `metrics-schema.yaml` |
| `schema` | Resource definitions, or parts several domains share, in JSON Schema | `-schema.yaml` | a json-schema.org meta-schema |
| `mock-data` | Sample records the mock server starts with | `-mock-data.yaml` | none |
| `config` | Records every deployment starts with ([Config-managed resources](resources.md#config-managed-resources)) | `-config.yaml` | `config-schema.yaml` |
| `overlay` | Changes applied to other contracts as they're built | `-overlay.yaml`, or none | OpenAPI Overlay 1.0 |
| `components` | Parts of an API, such as schemas and parameters, in a file of their own | none | none |
| `package` | A package's or a set's `blueprint.yaml` | the name `blueprint.yaml` | `blueprint-schema.yaml` |
| `custom` | A contract following a schema a package defines | none | the package's schema |

Rationale:

Moving or regrouping files changes nothing. No tool reads meaning into a
directory name or a file name beyond its type suffix. The list is
`CONTRACT_TYPES` in core's `src/contract-types.js`.

### Name schema by url

Name the schema a contract follows by its URL in `$schema` (`https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml`), never by its file name, and write no version; the URL says what the contract follows.

Rationale:

A schema's URL names it wherever it's installed, a package's own schemas
as well as the framework's; a file name could mean either. The build
refuses a file name or a version, saying what to write.

### Own contract type

Before declaring a kind of contract of your own, use a standard format, then one of the framework's types, then a field or annotation on an existing contract. When none fits, write a JSON Schema among your package's contracts, for example in a `schemas/` folder, with a title and a description saying when to write one; its contracts name it by URL and are custom. To shape the framework's registry or config for your entries, extend its schema with `allOf`; extend no other.

Rationale:

The framework checks a custom contract against its schema and does
nothing else with it, so each new type is work only its package's code
reads. A schema extending the registry or config schema keeps that type,
which the framework serves and checks. See [Contract types](../guides/contract-types.md).

### Domain declared

Every file that belongs to a domain declares it: `info.x-domain` on OpenAPI, AsyncAPI and Arazzo, `domain` on everything else. Shared building blocks (schemas, components) belong to no domain and declare none. An overlay belongs to no domain either; its top-level `x-domain` names the domain it changes ([Change by overlay](#change-by-overlay)).

A domain is a bounded context in Domain-Driven Design's sense: a part of a system with its own model and its own words, such as tickets or orders.

Rationale:

A domain is never inferred from a folder, a file name or an enum. A set's
domains are the ones its OpenAPI, AsyncAPI and rules documents declare;
any other file naming a domain none of them declare fails validation,
which catches a misspelling before it quietly starts a domain of its own.

### Attached by resource

A state machine attaches to the resource named for its `object`, and a composition to the resource it names, in whichever document of the domain declares it. A config catalog names the resource it seeds.

Rationale:

What something governs is a declaration, not a file-name match, so
splitting or renaming an API document never detaches its behavior.

### One source per route

Each route — method and path — is declared once in the whole set.

Rationale:

Two files declaring one route would leave which one is served to load
order. Validation refuses the pair (duplicate-route), and the build refuses
a hand-written operation that a generated one would replace.

### One resource per name

Give each resource a name no other resource in its domain has, across every file and package that declares the domain. A resource's name is the schema its item endpoint returns (`Ticket` for `/tickets/{ticketId}`).

Rationale:

A domain can span files and packages, but a state machine finds the
resource it governs by its domain and name, and the build names the
resource's events for them (`tickets.ticket.created`). Two resources
of one name in a domain would leave which one a machine governs, and
whose events are whose, to load order. Validation refuses the pair
(duplicate-resource), naming both files; rename one, or move it to a
domain of its own. The same name in two domains is no conflict.

### One source per event

Declare each event type once. Don't write a channel for an event the contracts generate: a resource's created, updated and deleted, or what a state machine declares in `emits`. Write an AsyncAPI document by hand only for an event nothing backs yet, and refer to a channel another document declares with `$ref`.

Rationale:

Two descriptions of one event can drift from what is sent. Validation
refuses a hand-written channel for a generated event (channel-generated),
so a hand-written one has to go once a resource or state machine backs
it, and refuses one event type declared by two hand-written documents,
in two files or two packages (duplicate-channel), naming both.

### Address from environment

Don't write `servers` in a contract or an overlay. The build gives every API in a domain one server, `${DOMAIN_URL}` (`${TICKETS_URL}` for tickets), and an adapter one named for its domain (`${TICKETS_ADAPTER_URL}`), and for its API too when the adapter declares [`x-api`](extensions.md#x-api) (`${TRANSCRIPTION_SESSIONS_ADAPTER_URL}`). Give the value in each environment's env file: `http://localhost:1080/tickets` for the mock server on your machine, `/tickets` for the mock in the Explorer's page, or wherever the environment deploys it.

Rationale:

Where an API runs differs by environment, so it's a release's value, not
the contract's, as the Twelve-Factor App keeps config out of the build.
Naming the variable for the domain, as Kubernetes names a service's
variables after the service, means nobody invents names and every
environment's file is predictable. A domain's APIs share one address,
so two of them can't declare the same route ([One source per route](#one-source-per-route)).
The build replaces `servers` a contract declares, and warns.

### Change by overlay

Change what another file declares with an overlay, never by editing it — above all, never by editing a framework file. Name the domain the overlay changes with `x-domain`, or one file no domain owns, such as the framework's shared schemas, with `extends`; never put `file` or `files` on an action. Make [settings](../guides/contract-sets.md#settings) for the whole set in its `blueprint.yaml`, not in an overlay.

Rationale:

A set's changes stay separate from what it builds on, so the framework and
its packages can be upgraded underneath them, and every change can be
reviewed as a change.

### Combine by domain and type

Declare in a registry file the domain whose list it is. Files of one domain's type combine into one list, and an entry id may appear in only one of them. In an annotations file, cite another domain's registry by listing its type under that domain in `registryDomains`, as `platform: [policies]`.

Rationale:

A registry is a domain's list: the domain that owns it publishes it, and
anyone can read it, so two domains can each have one of a type. A set
fills a list a package left open with a file of its own that declares
the package's domain. A duplicate id is a validation error
(duplicate-registry-entry), where it would otherwise be first one wins.

### Framework files

Name a framework file by its URL, `https://contracts.codeforamerica.org/core/` followed by its path in [base-contracts](../../base-contracts), never by the folder a build puts it in (`packages/@codeforamerica/blueprint-core/`). The build brings the framework's contracts into every set: its shared schemas and components and the platform domain. A domain with business meaning, such as transcription, is a package of its own, which comes when the set depends on it.

Rationale:

Every set gets the platform's infrastructure without writing it, and
takes a domain by depending on its package rather than carrying
contracts it does not use. A set includes any domain the same way.

### Scenarios

When you add or change a capability that takes several calls to see working, write an Arazzo scenario of it in your set's `contracts/scenarios/` folder, where `blueprint-scaffold domain` writes a domain's first one.

Writing:

- Show the capability, not the setup. Seed the records it starts from in the set's mock data, and refer to them by their seeded ids.
- Include only the steps that show the capability. Write a refusal as a step whose successCriteria expect its status, titled "Try to …: rejected (409)", in the workflow where it would happen.
- Open with `info.description`, one paragraph on who does what. Split the story into workflows, one per stage, each with a summary (its heading in the page) and a description (bullets on what happens in it).
- When the capability has situations beside its main path, such as rejections, a pause or a dropped connection, mark each of those workflows with [x-branch](extensions.md#x-branch). Use `x-branch: main` for the main path: start, the normal use, stop, each workflow reading the one before through `dependsOn` and `$workflows` outputs. Use `x-branch: other` for every other situation, and have each start from scratch, with its first step running the main path's opening by `workflowId`, so it runs on its own. Give no `x-branch` to a workflow only other workflows run as a step; the page shows it inside the step that runs it.
- When a scenario has more than one actor, list them in `info.x-actors` ([x-actors](extensions.md#x-actors)), with the same ids and names in every scenario of a capability, and on each step in `x-actors`, the one who starts it first. A step that registers a stub lists only the part it stands in for.
- Give each step a description whose first line is its title and whose bullets are what to notice. Say who does what (the support agent, the AI assistant, a state machine, an API) in plain, literal words.
- Name, in backticks, the contract elements that do the work, such as an action, a procedure, a ruleset, a fact, the event a reaction listens for, a composition or a field. The Explorer's Scenarios page shows each from the contracts.
- Take a value from a response as [Arazzo](standards.md#arazzo) in Standards says.

Rationale:

One file is the test (it runs against a fresh mock), the walkthrough (a tour in the Explorer's Scenarios
page, a step at a time), and a check any Arazzo runner can run against a
real system. How to write steps is in the mock server's
[Scenarios](../../../blueprint-mock-server/docs/mock-server.md#scenarios).

### Generated files

The build writes documents a set doesn't author, such as an API document beside each rules file and an events AsyncAPI document beside each OpenAPI document, into the build only. Never edit them.

Rationale:

What the contracts imply is documented the same way as what they declare,
from one source, so the two cannot drift.

## Contract packages

### Declare a package

Make contracts others use an npm package with a `blueprint.yaml` at its root, beside its `package.json`, giving `sources` (the folders that hold its contracts) and `url` (the URL prefix its files are known by, under a domain you control, ending in `/`). List the `blueprint.yaml` and each source folder in `package.json`'s `files`. Make no settings in a package's `blueprint.yaml`. Put the overlays the package's contracts need, such as roles they add to the framework's `RoleType`, in its sources; the build applies them wherever the package is used, before the set's own overlays.

Rationale:

npm already versions, publishes and installs packages, and its lock file
pins what a set uses, so a package needs only to say which of its files
are contracts and what they're called. package.json's fields are npm's;
blueprint.yaml is ours, with sources following Smithy's build file
(https://smithy.io/2.0/guides/smithy-build-json.html). Settings are the
choices of the set that uses the package, for its whole system, so the
build refuses a package that makes them.

### Ship metrics with a domain

Give a domain package a `DOMAIN-metrics.yaml` with what an organization would watch while it runs the domain, such as how often it fails and how long it takes. Work each out from the events and records the domain already has. Leave targets out unless every organization shares them: a project sets its own, or adds metrics of its own, as [Configure the platform](../administer/configuring.md#add-a-metric) shows. If a metric counts one of the domain's resources, add its collection to the framework's `MetricCollection` with an overlay in the package's sources, as transcription adds `sessions`.

Rationale:

A package is used by organizations that each need to know whether it works
for them, and the domain's authors know best what to watch. Shipping the
measures with the contracts means every organization starts with the same
definitions, which it can change by overlay, as metric layers such as dbt's
MetricFlow and Cube keep measures beside the models they read.

### Use a package

Use a package by listing it in the set's `package.json`, giving the set a `blueprint.yaml`, and building from that `blueprint.yaml`. List it in `dependencies`, or in `devDependencies` when the set is itself published and only the set uses it, such as the Explorer ([npm dependency kinds](standards.md#npm-dependency-kinds)); the build reads both, and `peerDependencies` and `optionalDependencies` too. Change what a package declares with an overlay ([Change by overlay](#change-by-overlay)), never by editing the installed files.

Rationale:

A set given as a folder uses no packages. Building from the blueprint.yaml
is what brings the set's packages and settings in; see
[Build and Release](../concepts/build-and-release.md).

### Refer by url

Refer to a file in another package by its URL, the package's url followed by the file's path within its source folder (`https://example.org/documents/schemas/document.yaml#/DocumentId`), never by where npm installs it. A file that declares its own `$id` uses that URL. Give a package a prefix no other package uses, and not one inside another's.

Rationale:

The URL is a name, as JSON Schema's $id is: nothing is fetched from it,
so a $ref works wherever the package is installed and whichever version
is pinned. [Framework files](#framework-files) applies the same rule to the framework.

### Depend as peers

List the contract packages a package uses in its `peerDependencies`, not its `dependencies`.

Rationale:

The set then installs one copy that every package shares, as TypeSpec
requires of its libraries (https://typespec.io/docs/extending-typespec/basics/).
Two copies of one package would give two files the same URL, so the build
refuses them.

### Share schemas

Before sharing a schema between domains in separate packages, check whether it belongs to one of them; when a word means different things in two domains, give each its own schema. When both truly use one schema, either put it in a small third package both list in `peerDependencies` (a shared kernel), or have the domain that owns it publish it and the other list that domain's package in `peerDependencies` (customer and supplier).

Rationale:

Both are Domain-Driven Design's context-mapping patterns. A shared kernel
ties every change to it to both teams, so keep it small; many "common"
schemas are one domain's, which the others refer to by id. Sharing a
schema between models that mean different things ties together what
should change separately. See [Contract Packages](../guides/contract-packages.md).

## Package docs

These rules are for a package's docs, not its contracts. Write a package's docs in a `docs/` folder at its root, as Markdown, and list `docs/` in its `package.json` `files` so they ship with it. Write only Markdown there: the build copies the folder into the build as it is.

- Sort docs that aren't a domain's, such as the framework's, into folders by kind: `getting-started/` for walkthroughs, `guides/` for one task each, `concepts/` for how something works and why, `conventions/` for rules for writing contracts, `patterns/` for designs to reuse, `decisions/` for decision records, one file per decision in the MADR format, named for the doc it comes from and numbered within it (`tickets-0003-short-title.md` for `tickets.md`). The Explorer shows each record under that doc. The same folder in several packages is one section in the Explorer's Docs.
- Give each folder a `README.md` that introduces the section. In its front matter, give `title`, the section's name, and `weight`, its place among sections, lowest first (getting-started 10, guides 20, concepts 30, conventions 40, patterns 50).
- Start every doc with front matter giving `description`: one sentence saying what the doc covers. The Explorer shows it under the doc's title and in its section's list. Add `weight` only when the doc must come before the others in its section, which are listed by title.
- Put a domain's own doc at the top of `docs/`, named for the domain (`docs/tickets.md`, which `blueprint-scaffold domain` writes); an older package may name it for the domain and its kind (`docs/tickets-architecture.md`). Put the domain's other docs beside it in `use/`, `administer/` and `extend/`, by who reads them. The Explorer lists the doc under Domains and on the domain's Docs, with a fold for each of those folders and its decisions. When a domain spans packages, put its docs in one of them. Write them as [Docs](docs.md) says.
- Open a doc with what it's about. Don't add status lines or "See also" lines to the top, and keep decisions in their own records, linked from the doc.
- Link the first mention of anything another doc explains, by the relative path between the two files, also into another package's `docs/` when every set that has your package has that one too, such as the framework's. Link to a package a set may not have by its URL on the web. Link to the glossary only for a term no doc explains.
- Link an API by the relative path to its contract file. The Explorer opens its page in the API reference, and GitHub opens the file. When the contract has several resources, name one with its anchor, such as `transcription-transcripts-openapi.yaml#transcription-profiles`; without one, the link opens the file.

Rationale:

The reasons for a design ship with the contracts they explain, and the
Explorer shows every package's docs/ folder, so no one keeps an index of
links. A docs/ folder beside the sources is how Backstage's TechDocs
and MkDocs' monorepo plugin find a package's docs. Which kinds a domain
carries, an architecture doc and whichever other Domain-Driven Design
artifacts earn their place, varies by domain; the naming holds
for each. Relative links keep working on GitHub, where packages sit side
by side, and the Explorer follows them to its own pages; a relative link
into a package the set doesn't have leads nowhere in the Explorer.
Sorting docs by kind follows Diátaxis (https://diataxis.fr/) and the
Kubernetes docs' Concepts, Tasks, Tutorials and Reference
(https://kubernetes.io/docs/contribute/style/page-content-types/). A
section's README.md with `title` and `weight` follows a Hugo section's
_index.md, which the Kubernetes docs use; README.md rather than _index.md
because GitHub shows a folder's README.md, and Docusaurus and MkDocs both
take it as a section's page. `description` in front matter is the field
Hugo and Docusaurus read for the same purpose.
Keeping docs beside what they describe follows Backstage's TechDocs
(https://backstage.io/docs/features/techdocs/how-to-guides), which puts
a docs/ folder beside each component's catalog-info.yaml, and Go's
doc.go beside a package's code (https://go.dev/blog/godoc). Both name
their files without the component's name because their folder is the
component. Here folders are for organizing only, so the file carries
the domain's name, as contract files do; that naming is ours.
