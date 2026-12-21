# @codeforamerica/blueprint-harness

> Shared sample contracts and generated artifacts for testing blueprint tooling packages

This is a private, internal package. It is not published to npm.

## What it contains

A complete sample blueprint project, used as the shared test fixture across all blueprint tooling packages (`blueprint-cli`, `blueprint-explorer`, `blueprint-rules-engine`, etc.). `contracts/domains/` has eligibility, communication and decision-support, and a checklist for intake. Intake comes from a contract package, in `packages/intake/`, which uses two others: document management, in `packages/document-management/`, and the platform registries of policies and patterns that intake and eligibility both cite, in `packages/registries/`.

| Directory | Contents |
|-----------|----------|
| `blueprint.yaml` | The contract set's `sources` and settings, the explorer's and intake's among them |
| `contracts/` | Source contract files — the inputs that tooling packages process |
| `packages/intake/` | A contract package the set uses, which uses the next two (see [Contract packages](#contract-packages)) |
| `packages/document-management/` | A contract package the set uses (see [Contract packages](#contract-packages)) |
| `packages/registries/` | A contract package of the platform `policies` and `patterns` registries intake and eligibility cite (see [Contract packages](#contract-packages)) |
| `environments/` | A folder for each environment, dev-browser, dev-browser-hybrid and dev-localhost: its `.env`, its overlay, its `routing.yaml` and its `portal.yaml`, which its release applies or carries |
| `adapters/` | The adapters environments' routing names, shared by the environments that use them |
| `explorer/` | The explorer's pages and sample audio, which its settings name (not generated) |
| `generated/build/` | The build, produced by `blueprint-build`, with the explorer's site in `dist/@codeforamerica/blueprint-explorer/`: the documentation, before any environment |
| `generated/release/NAME/` | The build released for each environment, with its config in `config/`. dev-localhost's, with no overlay and the mock server's addresses on this machine, is what the clients, the Postman collection, the schemas and the mock server's tests come from |
| `generated/portal/` | The explorer's portal: the build's site with each environment's release, put together by `blueprint-portal`. Compare it with the build's site to see what the portal adds |
| `generated/bundled/` | The build with every `$ref` inlined, by `blueprint-dereference` |
| `generated/clients/` | TypeScript clients produced by `blueprint-cli generate-ts-clients`, as it makes them by default |
| `generated/fetch-clients/` | The same clients sending with fetch (`--http-client=fetch`), which the explorer's playground bundles |
| `generated/contracts.json` | The dev-localhost release as one artifact, which the mock server's tests boot from |
| `generated/postman/`, `generated/schemas/` | A Postman collection, exported JSON Schemas |

Tests in every package name these folders through [`paths.js`](paths.js) rather than paths of their own: a test of the build reads `buildDir`, and a test that runs the contracts reads `releaseDir` or `contractsArtifact`.

## Contract packages

`packages/document-management/` is a contract package: its `blueprint.yaml` gives `sources: [contracts]` and `url: https://contracts.codeforamerica.org/harness/document-management/`. The harness's `package.json` depends on it, and the build writes its files under `generated/build/packages/@codeforamerica/blueprint-harness-document-management/`.

`packages/registries/` is another, with `url: https://contracts.codeforamerica.org/harness/registries/`: the program policies and contract patterns intake and eligibility both cite, as platform registry files. It's a shared kernel, a small model several contexts use, kept in a package of its own rather than in any one of them.

`packages/intake/`, with `url: https://contracts.codeforamerica.org/harness/intake/`, is a context that builds on others: its `package.json` lists document management, the registries package and `blueprint-core` in `peerDependencies`, and refers to their files by URL. Eligibility, still in the harness's own set, uses intake as intake publishes it: it reacts to intake's events and links to its records. The schemas only intake uses, such as `Household`, are in `packages/intake/contracts/schemas/`.

See [Contract Packages](../../docs/guides/contract-packages.md).

## What it is for

Two jobs, and the second matters more than it looks.

It is the shared fixture the tooling packages test against. It is also the only place the contract types are used *together*, by something that doesn't know which parts are load-bearing — which is a different test, and a harder one to pass.

Unit tests exercise one seam at a time and keep passing. Building something real against the whole set finds what they cannot. Writing the explorer's Scenarios page surfaced, among other things:

- a cross-domain subscription this contract set declares, which had never once run: the step was written in a shape the engine does not accept, and the schema permits that shape
- an event emitted with an empty payload, so even a correctly written subscriber had nothing to act on
- a field annotated `x-derived` whose expression was neither a derivation nor valid CEL — it only evaluated because the evaluator falls through to JavaScript
- a package export documented in three places and absent from `package.json`

Most of them share a shape: a contract declares something, code does the same job by hand, and both sides work while disagreeing. That is the failure this whole project exists to prevent, and nothing catches it except using the contracts end to end.

So when you add a feature to a tooling package, adding a contract here that exercises it is worth more than another unit test.

## What each contract type exercises

### OpenAPI specs

**[`packages/intake/contracts/intake-openapi.yaml`](packages/intake/contracts/intake-openapi.yaml)**
- State machine RPC endpoint injection (`submit`, `open`, `close`, `withdraw` actions)
- `x-enum-source: "slaTypes[].id"` — SLA type code field populated from SLA types file
- `x-enum-source: { source: "states[].id", machine: "Application" }` — status field populated from state machine
- `x-relationship` expand-style relationship injection
- Composition endpoint injection (from `intake-compositions.yaml`)
- State overlay customization: `countyCode` field added to `ApplicationWritable`, by the harness's `contracts/overlays/state-overlay.yaml`

**[`contracts/domains/eligibility/eligibility-openapi.yaml`](contracts/domains/eligibility/eligibility-openapi.yaml)**
- Rules endpoint injection (two POST endpoints added from `eligibility-rules.yaml`)
- `x-relationship` expand-style on determination fields
- Standard CRUD pattern (list, get, create, update, delete)

### State machine

**[`packages/intake/contracts/intake-state-machine.yaml`](packages/intake/contracts/intake-state-machine.yaml)**
- Multi-machine format (`machines[]` array with a single `Application` machine)
- Action steps: `set` (record timestamps) and `emit` (fire domain events)
- An actor guard: `withdraw` is limited to `applicant` and `case_worker`, so a caller without either gets a 403. The walk never calls it, so the walk passes with no roles
- SLA clock states (`running`, `stopped`, `paused`) on each lifecycle state

### SLA types

**[`packages/intake/contracts/intake-sla-types.yaml`](packages/intake/contracts/intake-sla-types.yaml)**
**[`contracts/domains/eligibility/eligibility-sla-types.yaml`](contracts/domains/eligibility/eligibility-sla-types.yaml)**
- SLA type definitions referenced via `x-enum-source: "slaTypes[].id"` in OpenAPI specs
- Multiple SLA types per domain (standard and expedited processing deadlines)

### Rules

**[`contracts/domains/eligibility/eligibility-rules.yaml`](contracts/domains/eligibility/eligibility-rules.yaml)**
- Two rulesets: `expeditedSnap` and `interviewProbes`
- Object and array input types (including nested array member fields)
- Fact-to-fact dependencies
- Endpoint generation: each ruleset with `endpoint:` produces a POST path injected into the eligibility OpenAPI spec

**[`contracts/domains/eligibility/eligibility-rules-examples.yaml`](contracts/domains/eligibility/eligibility-rules-examples.yaml)**
- Per-ruleset example inputs and expected outputs used for batch evaluation testing

### Annotations

**[`packages/intake/contracts/intake-annotations.yaml`](packages/intake/contracts/intake-annotations.yaml)**
**[`contracts/domains/eligibility/eligibility-annotations.yaml`](contracts/domains/eligibility/eligibility-annotations.yaml)**
- Field-level annotations with `reason`, `design`, and `policy` fields
- Policy citations linking fields to regulatory requirements

### Metrics

**[`packages/intake/contracts/intake-metrics.yaml`](packages/intake/contracts/intake-metrics.yaml)**
- Uses the `applications` MetricCollection value, which intake's own overlay adds to the base enum

**[`contracts/domains/eligibility/eligibility-metrics.yaml`](contracts/domains/eligibility/eligibility-metrics.yaml)**
- Uses the `determinations` MetricCollection value (extended from base via overlay)

### Compositions

**[`packages/intake/contracts/intake-compositions.yaml`](packages/intake/contracts/intake-compositions.yaml)**
- Composite view definition that generates an additional GET endpoint in the intake OpenAPI spec

### Scenarios

**[`contracts/scenarios/framework-features.arazzo.yaml`](contracts/scenarios/framework-features.arazzo.yaml)**
- The Scenarios page's walkthrough of the framework's core features, one workflow per feature — resources, composite views, an editable composition, state machines, rules, events and the mock's own controls — with one SNAP application as the example throughout
- The scenario the Scenarios page opens with (`first_tour` in the explorer's settings, in `blueprint.yaml`). Each step's first line is its title in the page, and its bullets are what to notice
- Written down, not worked out from the contracts, so it reads the same however the set changes

**[`contracts/scenarios/transcription.arazzo.yaml`](contracts/scenarios/transcription.arazzo.yaml)** and **[`transcription-chat.arazzo.yaml`](contracts/scenarios/transcription-chat.arazzo.yaml)**
- Transcribing a conversation two ways: spoken, with the session's adapter streaming to the service; and typed, a chat, with no session or service
- Each has a main path (start, the normal use, stop) and other situations (rejections, pausing, a dropped connection, closing after 30 minutes with nothing added and the rest), marked on each workflow with `x-branch` (see `docs/conventions/extensions.yaml`). Each other situation starts from scratch, its first step running the main path's opening by `workflowId`, so it runs on its own
- Use the same actors, by the same names, in both, so their steps can be compared
- Calls the sessions and transcripts APIs, and receives the events they send as Arazzo 1.1 AsyncAPI steps (`action: receive`), so a step shows the event the client hears
- Found by their contract type, not their folder — `scenarios/` is for organizing. Their domain comes from `info.x-domain`, which groups them in the Scenarios page's list
- Each runs as a test against a fresh mock (`blueprint-mock-server/tests/unit/harness-scenarios.test.js`) and is a scenario on the Scenarios page

**[`contracts/scenarios/suggestion-lifecycle.arazzo.yaml`](contracts/scenarios/suggestion-lifecycle.arazzo.yaml)**
- Rosa's interview, recorded as a transcript, with suggestions from the server's rules and from an AI assistant, including one that changes her household through the `applicationDetails` editable composition
- Declares its actors in `info.x-actors` and names them on each step's `x-actors` (see `docs/conventions/extensions.yaml`); the Scenarios page shows them as badges above each step's title

### Settings

**[`blueprint.yaml`](blueprint.yaml)**
- The set's settings: `relationships: { style: expand }` and `outputs: { generators: generated }`, the folder generators' files go in, written out though it's the default. No `events.source`: the harness names no real state, so its events' source is their context alone (`/intake`)
- Built from it (`--spec=blueprint.yaml`), so the settings apply

### Overlays

Each overlay names what it changes: a context with `x-domain`, or one file with the Overlay Specification's `extends`.

**[`contracts/overlays/transcription-profiles.yaml`](contracts/overlays/transcription-profiles.yaml)**
- Names its context, `x-domain: transcription`, and adds one profile to the transcription package's profile catalog (`transcription-transcripts-config.yaml`), with `update:`, as a state seeds its own: `fake-secured`, whose service asks you to sign in (`environments/dev-browser-hybrid/sign-in.yaml`)
- The scenarios use the package's own profiles: `whisper` for a spoken conversation, which the explorer runs in the page, and `typed` for a chat

**[`packages/intake/contracts/overlays/enums.yaml`](packages/intake/contracts/overlays/enums.yaml)**
- A package's own overlay, applied wherever intake is used, before the set's: adds intake's roles, `applicant` and `case_worker`, to the base `RoleType`, and `applications` to `MetricCollection`, each with `update:` on the list, which appends, so intake builds without the harness

**[`contracts/overlays/enums.yaml`](contracts/overlays/enums.yaml)**
- Appends `determinations`, which eligibility's metrics count, to the base `MetricCollection` enum
- Replaces the base `RoleType` with the harness's roles, which guard actors are validated against
- Names the base enums schema, which no context owns, with `extends` and its URL

**[`contracts/domains/transcription/transcription-registry-transcript-subjects.yaml`](contracts/domains/transcription/transcription-registry-transcript-subjects.yaml)**, and decision support's **[`suggestion-authors`](contracts/domains/decision-support/decision-support-registry-suggestion-authors.yaml)** and **[`suggestion-evidence-sources`](contracts/domains/decision-support/decision-support-registry-suggestion-evidence-sources.yaml)**
- What the transcription and decision-support packages' references may name in the harness: registries those packages leave empty, which the harness adds to as intake does (`packages/intake/contracts/decision-support-registry-suggestion-*.yaml`), each entry saying which resource it is

**[`contracts/overlays/playground-samples-services.yaml`](contracts/overlays/playground-samples-services.yaml)** and **[`playground-samples-profiles.yaml`](contracts/overlays/playground-samples-profiles.yaml)**
- Name the framework's files with `extends`, since the harness has a transcription-services registry of its own in the same context

**[`contracts/overlays/state-overlay.yaml`](contracts/overlays/state-overlay.yaml)**
- Names its context, `x-domain: intake`, and adds a `countyCode` field to `ApplicationWritable`, a sort field for it on the applications list, and its annotation: a state's field, which intake itself doesn't know

### Policies

**[`packages/registries/contracts/platform-registry-policies.yaml`](packages/registries/contracts/platform-registry-policies.yaml)**
- Platform-level eligibility policy definitions, from a package intake and eligibility share. It names the package's own kind of registry, [`schemas/policies-schema.yaml`](packages/registries/contracts/schemas/policies-schema.yaml), which extends core's registry schema so every policy has a `citation`: a registry like any other, with entries of its own shape

**[`packages/registries/contracts/platform-registry-patterns.yaml`](packages/registries/contracts/platform-registry-patterns.yaml)**
- The contract patterns the harness's contracts exercise, which their annotations cite

### A contract type of a package's own

**[`packages/intake/contracts/schemas/checklist-schema.yaml`](packages/intake/contracts/schemas/checklist-schema.yaml)**, **[`packages/intake/validators/checklists.js`](packages/intake/validators/checklists.js)** and **[`contracts/domains/intake/intake-document-checklist.yaml`](contracts/domains/intake/intake-document-checklist.yaml)**
- Intake declares a checklist type, a schema the framework doesn't have, and the set writes a checklist of it, which the build checks against intake's schema as type `custom`. Intake's validator checks what the schema can't, that each item's id is unique, and validation reports a duplicate as `@codeforamerica/blueprint-harness-intake/duplicate-item-id`. See [Contract Types](../../docs/guides/contract-types.md)

### Generators

Commands a package or the set lists in its `blueprint.yaml`, each run in the phase it names, which add to the build. See [Contract Packages](../../docs/guides/contract-packages.md#adding-to-the-build).

**[`packages/intake/generators/checklist-fields.js`](packages/intake/generators/checklist-fields.js)**, in the `build:load` phase
- Puts each intake checklist in intake's API. It returns two contracts, which join the set: a JSON Schema of the checklist's items, at intake's URL prefix (`https://contracts.codeforamerica.org/harness/intake/checklists/application-documents.yaml`), and an overlay adding `applicationDocumentsReceived` to `ApplicationWritable`, its schema a `$ref` to the first file's `#/$defs/Received`
- The field is in intake's API like any other: in the explorer, the mock server and the clients

**[`packages/intake/generators/checklist-page.js`](packages/intake/generators/checklist-page.js)**, in the `build:validate` phase
- Writes a printable page of each checklist, once the set passes validation. A page isn't a contract, so it's only written. The harness replaces it (next)

**[`contracts/overlays/checklist-page.yaml`](contracts/overlays/checklist-page.yaml)** and **[`generators/checklist-page.js`](generators/checklist-page.js)**
- The harness's own page in place of intake's: the overlay names intake's `blueprint.yaml` with `extends` and removes its `build:validate` generator, and the harness's `blueprint.yaml` lists its own. Only the set's own overlays can change a package's `blueprint.yaml`, and they're applied as the build loads, before any generator runs
- The page is for people, not a contract, so it's written under the harness's own folder in the build's `dist`, `dist/@codeforamerica/blueprint-harness/`

**[`packages/intake/contracts/schemas/intake-settings.yaml`](packages/intake/contracts/schemas/intake-settings.yaml)**
- Intake takes a setting: `receivedOn`, the schema each checklist's field goes on. Its `blueprint.yaml` names the schema as its `settingsSchema`, the harness gives the setting under `packages` in its own `blueprint.yaml`, and intake's generator reads it as `settings`

**The explorer**
- The harness lists `@codeforamerica/blueprint-explorer` in its `devDependencies` and gives its settings under `packages` in `blueprint.yaml`. Its generator makes the site in the build's `dist`, and `blueprint-portal` puts it together with the three releases in `generated/portal/`

### Shared schemas and components

**[`packages/intake/contracts/schemas/shared.yaml`](packages/intake/contracts/schemas/shared.yaml)** and **[`household.yaml`](packages/intake/contracts/schemas/household.yaml)**
- Schema types intake's API and rules use, such as `Address` and `Household`, kept with intake, the only context that uses them. Error responses come from core's base contracts (`components/responses.yaml`), as in any contract set.

## Regenerating generated outputs

Generated outputs are committed to this repo as golden files. Regenerate them when contracts change or when a script is updated and the output diff is intentional.

```bash
node packages/blueprint-harness/scripts/regenerate.js
```

It builds the browser bundles the explorer's site copies, then the contracts into `generated/build/`. It releases that build for each environment in `environments/` into `generated/release/`, and generates both sets of clients from dev-localhost's release. It puts the explorer's portal together from the build, the releases and the fetch clients in `generated/portal/`. It writes `generated/bundled/` from the build with `blueprint-dereference`, and generates the Postman collection, the schemas and `generated/contracts.json` from dev-localhost's release.

Review the git diff before committing — a golden update should match an intentional contract or script change.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
