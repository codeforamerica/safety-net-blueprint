# Target Architecture

> **Status: draft target.** This says where the blueprint's architecture is going, not how it works today. A citation such as [Evans 2015 p. 35] points to a source listed in full under [Sources](#sources). A rule with no source behind it is marked **ours**.

## North star

The blueprint is a framework for designing systems as Domain-Driven Design's bounded contexts, and for validating, mocking and documenting them from their contracts. It holds only the contracts for its own features, never a domain's. Each context is clearly defined and separate from the others, so anyone can find it, understand it, and use it in their own system: either by calling it where its owner runs it, or by running their own copy. Each system is designed with Domain-Driven Design's methods, and the blueprint-contracts skill guides that design.

## Principles

1. **Draw boundaries where words change meaning.** A *bounded context* ("context") is a part of a system with its own words, each with exactly one meaning inside it. Where a word changes meaning, you've crossed into another context: "account" may mean a login in one and a bank account in another. [Evans 2015 p. vi]; [Evans 2002].
2. **Each context is clearly defined and separate.** Its contracts are identifiable as its own, wherever they're packaged, so you can find a context in a *package* (an npm package, which is how contexts are distributed) and use it without taking anything else. A package can hold several contexts, and a context can span packages, as a Smithy namespace spans files; two definitions in a context that conflict are an error, as Smithy requires conflicting shapes to match (**ours**, after [Smithy, model]).
3. **The only way to reach a context is through its published contracts.** Others depend on those contracts, never on how the context is built [Evans 2015 pp. 35–36].
4. **Contexts relate through explicit relationships.** When one context's decisions affect another's, and not the other way around, the first is *upstream* and the second *downstream* [Evans 2015 p. 28]. The downstream context either takes the upstream one's model as it is, words and all, as a *conformist*, or translates it into its own words through an *anticorruption layer* [Evans 2015 pp. 33–34]. Here, a *composition* (a contract that assembles data from other contexts into one shape) is that layer (**ours**). It never edits the upstream context's files: when it runs its own copy, it changes that copy only from its own contract set, such as with an overlay; when it calls a context where its owner runs it, it uses that context as its owner offers it (**ours**, after [OpenAPI Overlay] and [Kustomize]).
5. **The framework holds only the contracts for its own features,** such as the events log (the record of everything that happens, which systems publish to and subscribe to), timers, and the annotation and registry contracts every system uses. It holds no domain's contracts, and no behavior specific to one context (**ours**).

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
- **Every context's and API's name is unique in the contract set,** and every event type begins with its context's name, so names from different packages can't clash. If two packages declare the same name, the contract set picks one of them; otherwise it's an error.
- **Packages in one repository stay independent.** Framework packages never depend on a package of contexts, and a package of contexts depends only on the framework and on other contexts' published contracts.

These rules follow how established contract tools handle the same problems: Buf (for Protocol Buffers), Smithy, TypeSpec and Gradle. [Sources](#sources) links each one.

### Adding a contract type

A package can declare a new kind of contract, with its own schema, and the framework checks documents against that schema without knowing the kind in advance.

Before declaring one, use what exists, in this order (**ours**):

1. a standard format (OpenAPI, AsyncAPI, JSON Schema, Arazzo, OpenAPI Overlay)
2. one of the framework's contract types
3. a field of your own, or an annotation, on an existing contract

This follows how Kubernetes lets teams add new kinds of object, each with its own schema. [Sources](#sources) links it.

## Milestones

Each milestone ends with something in use, and leaves everything working. Milestones 1 to 5 work on the harness, so every framework feature works across packages before any real context moves. Each milestone lists only what earlier ones haven't shown. Before any code is written, each milestone gets a short design note in its issue: the decisions it forces, what standards and prior art do for each, and a recommendation.

| Milestone | What it demonstrates |
|---|---|
| 1. Document management becomes a package | <ul><li>Resolve from packages at pinned versions — so a system gets the same contracts every build, and upgrades on purpose</li><li>A contract set with no packages works as today — so nobody has to switch at once</li><li>A context spanning packages, with conflicting definitions in it an error — so a team can publish one context as several packages</li><li>Every lookup by name saying which document or context it means — so two contexts, or two packages, can use the same word</li><li>Each package referred to by its own URL, mapped to the pinned version — so a `$ref` works wherever the package is installed</li><li>`$ref` to the framework's shared schemas — so packages use the framework's pagination, responses and other shared schemas instead of copying them</li><li>`x-relationship` to another package's record — so a record can point at one another context owns</li><li>File uploads declared in the contracts, not tied to document management's operations in the mock server — so uploads work from any package, and the mock server names no context (principle 5)</li><li>A scenario calling APIs across packages — so a scenario can test a whole system, not one package</li><li>Validate, bundle, export schemas, generate clients and Postman collections — so every tool works on a system built from packages</li><li>Settings resolve applies today (`x-relationship` style, `x-event-type-prefix`) — so a system's choices apply to every package it uses</li><li>Environments (`x-environments`, `${VAR}`) — so a deployment's values apply to every package</li><li>Adding entries to another package's registry (the harness's fake service in the framework's `transcription-services`) — so a system can fill in lists a package leaves open</li><li>Overlays pointing at a context, not a file path (the harness's `subject-types` overlay on the framework) — so an overlay doesn't depend on how a package lays out its files</li></ul> |
| 2. Intake becomes a package that uses document management | <ul><li>One package depending on another — so a context can build on other contexts, not only on the framework</li><li>Timer procedures (`requestTimer`, `cancelTimer`) moved into the framework, and inherited from it with `extends:` — so contract sets stop copying them; they belong with the framework's timers (principle 5)</li><li>A package's events in the one events log, including `/events/stream` — so subscribers see every package's events in one place</li><li>A package requesting timers and getting their callbacks — so deadlines work in a package</li><li>Rulesets, rule examples, generated graphs — so rules can come in a package</li><li>Editable composition in a package — so records changed together work in a package</li><li>Composition converting data into a ruleset's inputs — so a ruleset keeps its own words (principle 4)</li><li>Annotations, SLA types, metrics, registry entries, mock data and `x-enum-source` in a package — so every other contract type works from a package</li><li>Overlay changing another package (a county code on intake's application) — so a state can change a package it uses without editing it (principle 4)</li><li>The harness's shared schemas (`common/schemas/`) moved into intake, which is the only context that uses them — so they live with the context they belong to</li><li>Eligibility, still in the harness, subscribing to intake's event, linking to its records, reading its composition and using its `Household` schema with `$ref`, which is new to the harness — so a context can use another package's events, records, compositions and schemas</li><li>A composition in eligibility converting intake's records into eligibility's words, new to the harness — so a context can build its anticorruption layer over another package (principle 4)</li><li>`suggestion-lifecycle` scenario across packages — so Suggestions can change records in another package</li></ul> |
| 3. Events cross between systems that run in different places | <ul><li>Intake running in its own mock server, as its owner would run it — to stand in for a context someone else runs</li><li>The harness calling intake's APIs there — so a system can call a context where its owner runs it</li><li>Eligibility, in the harness, subscribing to intake's events from the other mock server — so a context can react to events from another place, as the assistant may need to</li></ul> |
| 4. A package declares its own contract type | <ul><li>A harness package declaring a contract type with its own schema, and the framework checking documents against it ([Adding a contract type](#adding-a-contract-type)) — so a package can bring a kind of contract the framework doesn't know, without changing the framework (principle 5), proven before the assistant needs it</li></ul> |
| 5. The explorer shows packages | <ul><li>The context map and explorer pages built from the contracts, without the hand-written `packages/blueprint-explorer/src/config.yaml` — that file describes safety net contexts by hand inside the framework (principle 5), and goes out of date</li><li>Which package each context, API and event comes from — so readers know where each thing comes from</li><li>Each package's own docs — so docs travel with the contracts they describe</li><li>Counting a context's contracts the way validation does — so the explorer and validation agree on what a context is</li><li>A package's own contract type — so a new kind of contract is documented like the others</li></ul> |
| 6. The assistant is built in ai-services, as its own package | <ul><li>Its contracts, service and docs created in ai-services — so the team that runs it owns it</li><li>Its profile as a contract type of its own — the first real use of milestone 4</li><li>The AI principles from `docs/architecture/cross-cutting/ai-services.md` moved there — so they live with the team that applies them</li></ul> |
| 7. The skill guides design with Domain-Driven Design's methods | <ul><li>The skill guiding design with Domain-Driven Design's methods, not by contract type — so systems are designed the way the [North star](#north-star) says</li><li>The skill producing each context's architecture doc, beside its contracts and linked to them and its scenarios — so the reasons for a design stay with its contracts</li><li>Which Domain-Driven Design artifacts a context's package carries, found by producing each for Transcription and Suggestions and keeping the ones that say something the contracts and scenarios don't — so the skill asks only for what earns its place</li><li>An explorer page walking through a scenario step by step — so a reader can follow how contexts work together</li></ul> |
| 8. Transcription and Suggestions move out of the framework | <ul><li>Transcription with a context name of its own, not `communication` — "communication" means something else to `safety-net-contracts`' notices (principle 1)</li><li>Deciding whether accepting a suggestion's change belongs to Suggestions or the framework — so Suggestions' package holds only what's theirs</li><li>The framework's mock server naming no context — so the framework knows no domain (principle 5)</li><li>Choosing packages instead of `x-capabilities` — so there's one way to choose what a system includes</li><li>The assistant's references to them, in ai-services, pointing at their new packages — so ai-services uses them from where they now live</li><li>`x-domain` and `x-capability` renamed — so the contracts' words match this document's (principle 1)</li><li>"Domain" only for the whole area of work; no "capability" or "base contracts" in the docs — so each word has one meaning (principle 1)</li><li>Their architecture docs produced with the skill — so the skill is tested on real contexts</li></ul> |
| 9. Later | <ul><li>`safety-net-contracts` and `docs/architecture/domains/` split into packages — so a state can take only the contexts it needs</li><li>This repository renamed for the framework — it holds the framework, not the safety net (principle 5)</li></ul> |

## Open questions

- **How a composition includes another context's records,** since it names them by schema only (`x-relationship` has `domain` for this). Settled in milestone 2.
- **Who checks a package's own contract type, beyond its schema.** The framework checks each document against the type's schema. Checks across documents, such as references to other contracts, and how the mock server and explorer treat the type, fall either to the package that declares it or to a way the framework offers to plug them in. Settled in milestone 4.
- **What a context and a part of one are called in the contracts,** and whether `x-domain` and `x-capability` are renamed. Settled in milestone 8.
- **Whether making an accepted suggestion's change belongs to Suggestions or to the framework,** as timers do. Settled in milestone 8.
- **How a contract set takes only some of a package's contexts,** replacing `x-capabilities`. Settled in milestone 8.
- **Compositions,** the contract type that assembles several kinds of record into one response: today it covers both read-only views and groups of records changed together, and an editable composition's records can still be changed one at a time, around it. Part of rethinking composition state.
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
- **Kubernetes** (a system for running software in containers): lets teams add new kinds of object, each with its own schema. [Kubernetes, CRDs] https://kubernetes.io/docs/tasks/extend-kubernetes/custom-resources/custom-resource-definitions/
