# Target Architecture

> **Status: draft target.** This says where the blueprint's architecture is going, not how it works today. A citation such as [Evans 2015 p. 35] points to a source listed in full under [Sources](#sources). A rule with no source behind it is marked **ours**.

## North star

The blueprint is a framework for designing systems as Domain-Driven Design's bounded contexts, and for validating, mocking and documenting them from their contracts. It holds only the contracts for its own features, never a domain's. Each context is clearly defined and separate from the others, so anyone can find it, understand it, and use it in their own system: either by calling it where its owner runs it, or by running their own copy. Each system is designed with Domain-Driven Design's methods, and the blueprint-contracts skill, instructions an AI coding assistant follows to work out with a developer which contracts to write, guides that design.

## Principles

1. **Draw boundaries where words change meaning.** A *bounded context* ("context") is a part of a system with its own words, each with exactly one meaning inside it. Where a word changes meaning, you've crossed into another context: "account" may mean a login in one and a bank account in another. [Evans 2015 p. vi]; [Evans 2002]. The contracts call a context a *domain* (`x-domain`), as service catalogs such as Backstage do for systems that "form a bounded context" [Backstage]. "Context" alone already means something else in what the contracts use. CloudEvents, for example, calls the `id`, `source` and `type` of every event its "context attributes" [CloudEvents].
2. **Each context is clearly defined and separate.** Its contracts are identifiable as its own, wherever they're packaged, so you can find a context in a *package* (an npm package, which is how contexts are distributed) and use it without taking anything else. A package can hold several contexts, and a context can span packages, as a Smithy namespace spans files; two definitions in a context that conflict are an error, as Smithy requires conflicting shapes to match (**ours**, after [Smithy, model]).
3. **The only way to reach a context is through its published contracts.** Others depend on those contracts, never on how the context is built [Evans 2015 pp. 35–36].
4. **Contexts relate through explicit relationships.** When one context's decisions affect another's, and not the other way around, the first is *upstream* and the second *downstream* [Evans 2015 p. 28]. The downstream context either takes the upstream one's model as it is, words and all, as a *conformist*, or translates it into its own words through an *anticorruption layer* [Evans 2015 pp. 33–34]. Here, a *composition* (a contract that assembles data from other contexts into one shape) is that layer (**ours**). It never edits the upstream context's files: when it runs its own copy, it changes that copy only from its own contract set, such as with an overlay; when it calls a context where its owner runs it, it uses that context as its owner offers it (**ours**, after [OpenAPI Overlay] and [Kustomize]).
5. **The framework holds only the contracts for its own features,** such as the event log (the record of everything that happens, which systems publish to and subscribe to), timers, and the annotation and registry contracts every system uses. It holds no domain's contracts, and no behavior specific to one context (**ours**).

## How it works

### Using a context someone else owns

There are two ways: call it where its owner runs it, or run your own copy [Evans 2015 p. 41]. Which one depends on your data (**ours**):

- **If it keeps your data or changes your records, run your own copy** as part of your system. For example, a context that holds proposed changes to your records until someone accepts them.
- **If it doesn't, call it where its owner runs it.** For example, an AI assistant that reads a transcript you send and sends back proposed changes, keeping nothing.

Either way, it stays a separate context with its own words, and you never edit its package's files.

### Packages and contract sets

A *contract set* is one system's solution space, written down: its own contexts' contracts, and the packages it uses, at which versions, and which of their contexts it takes. DDD separates the *problem space*, the work itself, from the *solution space*, the software built for it [Vernon 2016]; the name "contract set" is **ours**.

- **Versions are pinned,** so a system gets the same contracts every time it's built, until someone upgrades.
- **A system can take some contexts from a package and leave the rest.**
- **Every context's name is unique in the contract set, and a context's documents are its API,** named by the context. A part of a context deployed apart from the rest can declare an API of its own within it (`info.x-api`), named uniquely within the context. Every event type begins with its context's name, so names from different packages can't clash. If two packages declare the same name, the contract set picks one of them; otherwise it's an error.
- **Packages in one repository stay independent.** Framework packages never depend on a package of contexts, and a package of contexts depends only on the framework and on other contexts' published contracts.

These rules follow how established contract tools handle the same problems: Buf (for Protocol Buffers), Smithy, TypeSpec and Gradle. [Sources](#sources) links each one.

### Adding a contract type

A package can declare a new kind of contract, with its own schema, and the framework checks documents against that schema without knowing the kind in advance.

Before declaring one, use what exists, in this order (**ours**):

1. a standard format (OpenAPI, AsyncAPI, JSON Schema, Arazzo, OpenAPI Overlay)
2. one of the framework's contract types
3. a field of your own, or an annotation, on an existing contract

This follows how Kubernetes lets teams add new kinds of object, each with its own schema. [Sources](#sources) links it.

### Build and release

A contract set goes through two steps, each a command, and packages plug into each one:

- **Build:** the set's contracts and its packages' contracts become one tested set, the same for every environment. Packages' generators add or change contracts on the way, and once the build passes validation they make files for people, such as the Explorer's documentation.
- **Release:** a build is released once per environment, with that environment's values and overlays applied, its routing checked, and its other config carried along. Packages' release generators then make what depends on the environment, such as clients with its addresses.

Running a release is the implementer's application, not the blueprint's. The blueprint's mock server and the Explorer's portal are reference implementations that each take a release.

This is the split the Twelve-Factor App calls build, release, run [Twelve-Factor]: build once, release that build for each environment, and run only a release. Generators that plug into one pipeline follow protoc's plugins [Buf, generation].

## Milestones

Each milestone ends with something in use, and leaves everything working. Up to milestone 10, every milestone except the assistant's (5) is built on the test harness (`packages/blueprint-harness`, a sample contract set the tooling's tests use), so a framework feature is shown across packages there before a real context relies on it. Each milestone lists only what earlier ones haven't shown. Milestones 1, 2, 3 and 10 are done, each marked **Done** below. Before any code is written for a milestone, it gets a short design note: the decisions it forces, what standards and prior art do for each, and a recommendation.

| Milestone | Purpose | What it shows |
|---|---|---|
| 1. Document management becomes a package. **Done** | Contexts are distributed as packages a system pins and builds from (principle 2). | The harness's document management becomes a package its contract set uses. Packages resolve at pinned versions, files are named by URL, settings live in `blueprint.yaml`, overlays name a context, and every tool works across packages. |
| 2. Intake becomes a package that uses document management. **Done** | A context builds on another's published contracts as they are, a *conformist* relationship [Evans 2015 p. 33]; and contexts that truly share part of a model share only that, in a small package both depend on, a *shared kernel* [Evans 2015] (principles 3 and 4). | Intake becomes a package that depends on document management, and everything intake has works from it. Eligibility, still in the harness, keeps using intake across the boundary. The program policies both cite move into a small package of platform registries, which both depend on as published. The timer procedures move into the framework, since a package can't inherit them from the set that uses it. |
| 3. A package declares its own contract type. **Done** | A package can bring a kind of contract the framework doesn't know ([Adding a contract type](#adding-a-contract-type), principle 5). | A harness package declares a contract type with its own schema, and the framework checks documents against it without knowing the type in advance. |
| 4. The portal is organized by context | Anyone can find each context and use it on its own (principle 2). The developer portal is how people use the contexts that follow, starting with the assistant, so it comes first. | Each context is shown on its own, borrowing the idea, where it fits, from tools such as Storybook that show each UI component apart from the app that uses it [Storybook]: its package and the packages it depends on, its APIs, events and state machines, and its scenarios running in a mock with only that context and its dependencies loaded. The context map, drawn from the contracts, is the way in, and shows the kind of each relationship between contexts the contracts declare: conformist, anticorruption layer or shared kernel. |
| 5. The assistant is built in ai-services (Code for America's repository for AI services), as its own package. The assistant is an AI service that follows a conversation and proposes changes to records for a person to accept | The team that runs a context owns it ([Using a context someone else owns](#using-a-context-someone-else-owns)). | The assistant's contracts, service and docs live in ai-services, with its profile as a contract type of its own, the first real use of milestone 3. Events between it and the system cross a real network: subscriptions, retries and signed deliveries. |
| 6. Records changed together as one | A context's records that must stay consistent change together through one entry point, what Domain-Driven Design calls an *aggregate* [Evans 2015], and views of other records stay read-only. | Editable compositions already change their records all or nothing. What's left: rules that span the aggregate's records, such as exactly one primary applicant; deciding whether its records may still be changed around it, through their own APIs; and a read view no longer owning data of its own, as `applicationReview`'s review progress does today. |
| 7. A context translates another's model into its own words | A downstream context keeps its own words by translating an upstream one's model through an *anticorruption layer* [Evans 2015 p. 34] (principle 4). | Eligibility translates intake's records into its own words, with a composition that maps them into a ruleset's inputs and is checked at both ends. |
| 8. Contexts run in separate pages and talk to each other | A system can use a context that runs somewhere else ([Using a context someone else owns](#using-a-context-someone-else-owns)). | Two pages on one static site, intake's and eligibility's, each running its context's mock, call each other and hear each other's events through the browser, with no server; a front end page on the same site calls either. |
| 9. The skill guides design with Domain-Driven Design's methods | Systems are designed with Domain-Driven Design's methods ([North star](#north-star)). | The blueprint-contracts skill guides design by Domain-Driven Design's methods rather than by contract type, and produces each context's architecture doc beside its contracts. |
| 10. Transcription and decision support move out of the framework. **Done** | The framework holds only the contracts for its own features (principle 5). | Transcription and decision support, whose resource is the Suggestion, become packages of their own (`@codeforamerica/contracts-transcription` and `@codeforamerica/contracts-decision-support`), the mock server names neither, and choosing packages replaces the `capabilities` setting. |
| 11. The safety net's contexts move into packages | A state takes only the contexts it needs, and other systems can use the general ones ([Packages and contract sets](#packages-and-contract-sets)). | `safety-net-contracts` keeps intake and eligibility; the contexts that aren't specific to the safety net move into packages, with their docs. |
| 12. Later | Work that waits on a real need. | <ul><li>What an upload does, declared in the contracts as steps a state machine runs when a record is created, rather than in the mock server's code for document management — so uploads work from any package, and the mock server names no context (principle 5)</li><li>Whether file names keep their context's name (`intake-openapi.yaml`) once each package holds one context — they carry it because folders are for organizing only</li><li>One context annotating another's ruleset facts — today a context annotates another's events, which already name their context</li><li>This repository renamed for the framework — it holds the framework, not the safety net (principle 5)</li><li>This document folded into the standing architecture docs, each decision into the doc of what it decides, and removed — so the plan doesn't outlive its work</li></ul> |

## Open questions

- **How a composition includes another context's records,** since it names them by schema only (`x-relationship` has `domain` for this). To settle in milestone 7.
- **Who checks a package's own contract type, beyond its schema.** Settled in milestone 3: the framework checks each document against the type's schema, and the package that declares the type checks the rest, such as references to other contracts, with validators, commands its `blueprint.yaml` lists that validation runs on the whole contract set. The framework's own checks across documents use the same interface. The mock server doesn't serve the type, and anything made from it comes from the package's own generators ([Contract Types](../../packages/blueprint-core/docs/guides/contract-types.md#checks-across-contracts)).
- **Whether making an accepted suggestion's change belongs to decision support or to the framework,** as timers do. Settled in milestone 10: decision support makes it. The Suggestion state machine's `accept` action makes the proposed call, as the person accepting, with the framework's general `call` step ([Decision Support](../../packages/decision-support/docs/decision-support.md)).
- **How a contract set takes only some of a package's contexts,** replacing the `capabilities` setting. Settled in milestone 10: each context is a package of its own, and a set takes the ones it depends on. The build refuses `x-capabilities`, saying so.
- **Compositions,** the contract type that assembles several kinds of record into one response: today it covers both read-only views and groups of records changed together, and an editable composition's records can still be changed one at a time, around it. Part of rethinking composition state. To settle in milestone 6.
- **Version conflicts:** take the highest version every package accepts, as Smithy does [Smithy, build], or require one copy, as TypeSpec does [TypeSpec, libraries].

## Sources

### Domain-Driven Design

- [Evans 2015] Eric Evans, *Domain-Driven Design Reference* (2015). A short book summarizing DDD's definitions and patterns, free as a PDF. https://www.domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf
- [Vernon 2016] Vaughn Vernon, *Domain-Driven Design Distilled* (2016), a book; the publisher's free sample and index, where "problem space" and "solution space" are listed. https://ptgmedia.pearsoncmg.com/images/9780134434421/samplepages/9780134434421.pdf
- [Evans 2002] Eric Evans, an excerpt from the draft of his book *Domain-Driven Design*, presented at the PLoP 2002 conference. https://hillside.net/plop/plop2002/final/DomainDrivenDesign_Excerpt_PLoP2002.pdf

### Standards and prior art

- **Buf** (tooling for Protocol Buffers): pins versions in a lock file, and lets a build take only some of a module's files. [Buf, dependencies] https://buf.build/docs/bsr/module/dependency-management/ ; [Buf, generation] https://buf.build/docs/configuration/v2/buf-gen-yaml/
- **Smithy** (AWS's language for describing services): builds filtered copies of a model, qualifies names by namespace, and resolves version conflicts by taking the highest version every package accepts. [Smithy, build] https://smithy.io/2.0/guides/smithy-build-json.html ; [Smithy, model] https://smithy.io/2.0/spec/model.html
- **TypeSpec** (Microsoft's language for describing APIs): distributes libraries as npm packages, qualifies names by namespace, reports a name that could mean two things as an error, keeps independent packages in one repository, and requires one copy of each library. [TypeSpec, libraries] https://typespec.io/docs/extending-typespec/basics/ ; [TypeSpec, namespaces] https://typespec.io/docs/language-basics/namespaces/ ; [TypeSpec, messages] https://github.com/microsoft/typespec/blob/main/packages/compiler/src/core/messages.ts ; [TypeSpec, repository] https://github.com/microsoft/typespec/tree/main/packages
- **Gradle** (a Java build tool): makes a build choose when two dependencies provide the same thing. [Gradle] https://docs.gradle.org/current/userguide/component_capabilities.html
- **OpenAPI Overlay** (the OpenAPI Initiative's format for changes to an API description): describes "a set of changes to be applied or 'overlaid' onto an existing OpenAPI description." [OpenAPI Overlay] https://spec.openapis.org/overlay/v1.0.0.html
- **Kustomize** (a Kubernetes tool): customizes YAML files someone else wrote, "leaving the original YAML untouched and usable as is." [Kustomize] https://github.com/kubernetes-sigs/kustomize
- **The Twelve-Factor App** (a method for building software as a service): keeps build, release and run separate, and puts what differs between deployments in the environment, not the build. [Twelve-Factor] https://12factor.net/build-release-run
- **Backstage** (Spotify's catalog of an organization's software): groups systems that "form a bounded context" into a *domain*. [Backstage] https://backstage.io/docs/features/software-catalog/system-model
- **CloudEvents** (the CNCF's format for describing events): calls an event's metadata, such as its `id`, `source` and `type`, its "context attributes". [CloudEvents] https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md
- **Storybook** (a tool for building user interface components): shows each component on its own, apart from the app that uses it. [Storybook] https://storybook.js.org/docs
- **Kubernetes** (a system for running software in containers): lets teams add new kinds of object, each with its own schema. [Kubernetes, CRDs] https://kubernetes.io/docs/tasks/extend-kubernetes/custom-resources/custom-resource-definitions/
