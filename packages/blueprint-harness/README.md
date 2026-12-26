# @codeforamerica/blueprint-harness

> Shared sample contracts and generated artifacts for testing blueprint tooling packages

This is a private, internal package. It is not published to npm.

## What it contains

A test contract set: a complete sample system, used as the shared test fixture across the blueprint's framework packages (`blueprint-cli`, `blueprint-explorer`, `blueprint-mock-server`, `blueprint-rules-engine` and the rest). Its contracts are shaped like a government benefits program, but they're fictional and exist only to test the tools. For contracts meant to be used, see the [safety net contracts](../safety-net-contracts/README.md).

`contracts/domains/` has the harness's own eligibility domain, and files the set adds to other domains: entries for the decision-support and transcription packages' registries, transcription annotations and sample records, and a checklist for intake. Intake comes from a contract package, in `packages/intake/`, which uses three others: document management, in `packages/document-management/`, the platform registries of policies and patterns that intake and eligibility both cite, in `packages/registries/`, and the decision-support package. The set also depends on the decision-support and transcription packages.

| Directory | Contents |
|-----------|----------|
| `blueprint.yaml` | The contract set's `sources` and settings, the Explorer's, transcription's and intake's among them |
| `contracts/` | Source contract files — the inputs that tooling packages process |
| `packages/intake/` | A contract package the set uses, which uses the next two and the decision-support package (see [Contract packages](#contract-packages)) |
| `packages/document-management/` | A contract package the set uses (see [Contract packages](#contract-packages)) |
| `packages/registries/` | A contract package of the platform `policies` and `patterns` registries intake and eligibility cite (see [Contract packages](#contract-packages)) |
| `environments/` | A folder for each environment, which its release applies or carries. Each has its `.env` and `portal.yaml`; dev-browser and dev-browser-hybrid have a `routing.yaml`; dev-browser-hybrid has an overlay, `sign-in.yaml` |
| `adapters/` | The adapters environments' routing names, shared by the environments that use them |
| `explorer/` | The Explorer's pages, which its settings name, and the sample audio that transcription's settings name (`playground.sample`); not generated. The one page, `pages/fake-sign-in.html`, is the stand-in sign-in page dev-browser-hybrid signs in through: it signs in anyone, by any name and role, so signing in can be tried with nothing running |
| `generated/build/` | The build, produced by `blueprint-build`, with the Explorer's site in `dist/@codeforamerica/blueprint-explorer/`: the documentation, before any environment |
| `generated/release/NAME/` | The build released for each environment, with its config in `config/`. dev-localhost's, with no overlay and the mock server's addresses on this machine, is what the clients, the Postman collection, the schemas and the mock server's tests come from |
| `generated/portal/` | The Explorer's portal: the build's site with each environment's release, put together by `blueprint-portal`. Compare it with the build's site to see what the portal adds |
| `generated/bundled/` | The build with every `$ref` inlined, by `blueprint-dereference` |
| `generated/clients/` | TypeScript clients produced by `blueprint-generate-ts-clients` |
| `generated/contracts.json` | The dev-localhost release as one artifact, which the mock server's tests boot from |
| `generated/postman/`, `generated/schemas/` | A Postman collection, exported JSON Schemas |

Tests in every package name these folders through [`paths.js`](paths.js) rather than paths of their own: a test of the build reads `buildDir`, and a test that runs the contracts reads `releaseDir` or `contractsArtifact`.

## Contract packages

`packages/document-management/` is a contract package: its `blueprint.yaml` gives `sources: [contracts]` and `url: https://contracts.codeforamerica.org/harness/document-management/`. The harness's `package.json` depends on it, and the build writes its files under `generated/build/packages/@codeforamerica/blueprint-harness-document-management/`.

`packages/registries/` is another, with `url: https://contracts.codeforamerica.org/harness/registries/`: the program policies and contract patterns intake and eligibility both cite, as platform registry files. Each names the platform as its domain, so a domain that cites one depends on the platform.

`packages/intake/`, with `url: https://contracts.codeforamerica.org/harness/intake/`, is a domain that builds on others: its `package.json` lists document management, the registries package, the decision-support package and `blueprint-core` in `peerDependencies`, and refers to their files by URL. Eligibility, still in the harness's own set, uses intake as intake publishes it: it reacts to intake's events and links to its records. The schemas only intake uses, such as `Household`, are in `packages/intake/contracts/schemas/`.

See [Contract Packages](../blueprint-core/docs/guides/contract-packages.md).

## What it is for

It's the shared fixture the framework packages test against, and the only place every contract type is used *together*: the build, the Explorer, the mock server and the clients all run on the same set. Unit tests exercise one piece at a time; the harness catches what they can't: code that does by hand what a contract declares, so the two can disagree unnoticed, such as a subscription in a shape the schema allows but the engine doesn't run. It covers:

- the framework's contract types, listed below, and a contract type of a package's own
- contract packages that depend on each other, and a set that overlays them
- generators, in more than one build phase, and package settings
- scenarios that run as tests against a fresh mock, and as the Explorer's Scenarios page
- environments that run the mock in the page, sign in through a stand-in provider, or call a server on this machine

When you add a feature to a framework package, add a contract here that exercises it: it's worth more than another unit test.

## What each contract type exercises

### OpenAPI specs

**[`packages/intake/contracts/intake-openapi.yaml`](packages/intake/contracts/intake-openapi.yaml)**
- Endpoints the build adds for each state machine action: `submit`, `open`, `close` and `withdraw` on applications; `start`, `process-suggestions` and `complete` on interviews
- `x-enum-source: "slaTypes[].id"` — SLA type code field populated from the SLA types file
- `x-enum-source: "states[].id"` — the application's status, populated from its state machine
- `x-enum-source: { source: "states[].id", machine: Interview }` — the interview's status, in the object form, which names the machine
- `x-relationship` expand-style relationship injection
- Composition endpoint injection: `applicationSummary`, `interviewFlagsInputs`, `applicationReview` and `applicationDetails`, from `intake-compositions.yaml`
- A field an overlay adds: `countyCode` on `ApplicationWritable`, by the harness's `contracts/overlays/state-overlay.yaml`

**[`contracts/domains/eligibility/eligibility-openapi.yaml`](contracts/domains/eligibility/eligibility-openapi.yaml)**
- Rules endpoint injection: a POST endpoint added from `eligibility-rules.yaml`
- `x-relationship` with `style: links-only` on determination and decision fields: to intake's applications, across domains, and to the parent determination
- List, get, create and update of determinations, and list and get of their decisions

### State machine

**[`packages/intake/contracts/intake-state-machine.yaml`](packages/intake/contracts/intake-state-machine.yaml)**
- Multi-machine format: a `machines[]` array with an `Application` machine and an `Interview` machine
- Action steps: `set` (record timestamps) and `emit` (fire domain events)
- Procedures that evaluate a ruleset and propose decision-support suggestions, with `call`, `evaluate`, `forEach` and `catch`, on the `Interview` machine
- An actor guard: `withdraw` is limited to `applicant` and `case_worker`, so a caller without either gets a 403. The framework-features scenario never calls it, so it runs with no roles

**[`contracts/domains/eligibility/eligibility-state-machine.yaml`](contracts/domains/eligibility/eligibility-state-machine.yaml)**
- A `Determination` machine in the set's own domain, with a guard on a CEL condition over the record's decisions (`allProgramsResolved`) and an action, `complete`, that emits an event eligibility's metrics count
- A subscription across domains: on intake's `intake.application.submitted` event, a `call` step creates a determination for the application, the event's subject (`$this.subject`)

### SLA types

**[`packages/intake/contracts/intake-sla-types.yaml`](packages/intake/contracts/intake-sla-types.yaml)**
**[`contracts/domains/eligibility/eligibility-sla-types.yaml`](contracts/domains/eligibility/eligibility-sla-types.yaml)**
- SLA type definitions referenced via `x-enum-source: "slaTypes[].id"` in OpenAPI specs
- Two SLA types in intake (`snap_standard` and `medicaid_standard`), and one in eligibility (`snap_expedited`)

### Rules

**[`contracts/domains/eligibility/eligibility-rules.yaml`](contracts/domains/eligibility/eligibility-rules.yaml)**
- One ruleset, `expeditedSnap`, with object inputs and fact-to-fact dependencies
- Endpoint generation: a ruleset with `endpoint:` produces a POST path injected into the domain's OpenAPI spec

**[`packages/intake/contracts/intake-rules.yaml`](packages/intake/contracts/intake-rules.yaml)**
- One ruleset, `interviewFlags`, with `endpoint:`: object and array inputs, `constants` an overlay can change, and flags it outputs under `flagged`, which the `Interview` machine evaluates and turns into suggestions

**[`contracts/domains/eligibility/eligibility-rules-examples.yaml`](contracts/domains/eligibility/eligibility-rules-examples.yaml)** and **[`packages/intake/contracts/intake-rules-examples.yaml`](packages/intake/contracts/intake-rules-examples.yaml)**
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
- Four compositions, each adding an endpoint to intake's API: `applicationSummary`, `interviewFlagsInputs`, `applicationReview`, and `applicationDetails`, which is editable

### Scenarios

**[`contracts/scenarios/framework-features.arazzo.yaml`](contracts/scenarios/framework-features.arazzo.yaml)**
- The Scenarios page's walkthrough of the framework's core features, one workflow per feature — resources, composite views, an editable composition, state machines, rules, events and the mock's own controls — with one SNAP application as the example throughout
- The scenario the Scenarios page opens with (`sections.scenarios.first` in the Explorer's settings, in `blueprint.yaml`). Each step's first line is its title in the page, and its bullets are what to notice
- Written down, not worked out from the contracts, so it reads the same however the set changes

**[`contracts/scenarios/transcription.arazzo.yaml`](contracts/scenarios/transcription.arazzo.yaml)** and **[`transcription-chat.arazzo.yaml`](contracts/scenarios/transcription-chat.arazzo.yaml)**
- Transcribing a conversation two ways: spoken, with the session's adapter streaming to the service; and typed, a chat, with no session or service
- Each has a main path (start, the normal use, stop) and other situations (rejections, pausing, a dropped connection, closing after 30 minutes with nothing added and the rest), marked on each workflow with `x-branch` (see [`extensions.md`](../blueprint-core/docs/conventions/extensions.md)). Each other situation starts from scratch, its first step running the main path's opening by `workflowId`, so it runs on its own
- Use the same actors, by the same names, in both, so their steps can be compared
- Calls the sessions and transcripts APIs, and receives the events they send as Arazzo 1.1 AsyncAPI steps (`action: receive`), so a step shows the event the client hears
- Found by their contract type, not their folder — `scenarios/` is for organizing. Their domain comes from `info.x-domain`, which groups them in the Scenarios page's list
- Each runs as a test against a fresh mock (`blueprint-mock-server/tests/unit/harness-scenarios.test.js`) and is a scenario on the Scenarios page

**[`contracts/scenarios/suggestion-lifecycle.arazzo.yaml`](contracts/scenarios/suggestion-lifecycle.arazzo.yaml)**
- An interview with a sample applicant, Rosa, recorded as a transcript, with suggestions from the server's rules and from an AI assistant, including one that changes her household through the `applicationDetails` editable composition
- Declares its actors in `info.x-actors` and names them on each step's `x-actors` (see [`extensions.md`](../blueprint-core/docs/conventions/extensions.md)); the Scenarios page shows them as badges above each step's title

### Settings

**[`blueprint.yaml`](blueprint.yaml)**
- The set's settings: `relationships: { style: expand }` and `outputs: { generators: generated }`, the folder generators' files go in, written out though it's the default. No `events.source`: the harness names no real deployment, so its events' source is their domain alone (`/intake`)
- Built from it (`--spec=blueprint.yaml`), so the settings apply

### Overlays

Each overlay names what it changes: a domain with `x-domain`, or one file with the Overlay Specification's `extends`.

**[`contracts/overlays/transcription-profiles.yaml`](contracts/overlays/transcription-profiles.yaml)**
- Names its domain, `x-domain: transcription`, and adds one profile to the transcription package's profile catalog (`transcription-transcripts-config.yaml`), with `update:`, as a deployment seeds its own: `fake-secured`, whose service asks you to sign in (`environments/dev-browser-hybrid/sign-in.yaml`)
- The scenarios use the package's own profiles: `whisper` for a spoken conversation, which the Explorer runs in the page, and `typed` for a chat

**[`packages/intake/contracts/overlays/enums.yaml`](packages/intake/contracts/overlays/enums.yaml)**
- A package's own overlay, applied wherever intake is used, before the set's: adds intake's roles, `applicant` and `case_worker`, to the base `RoleType`, and `applications` to `MetricCollection`, each with `update:` on the list, which appends, so intake builds without the harness

**[`contracts/overlays/enums.yaml`](contracts/overlays/enums.yaml)**
- Appends `determinations`, which eligibility's metrics count, to the base `MetricCollection` enum
- Replaces the base `RoleType` with the harness's roles, which guard actors are validated against
- Names the base enums schema, which no domain owns, with `extends` and its URL

**[`contracts/overlays/playground-samples-services.yaml`](contracts/overlays/playground-samples-services.yaml)** and **[`playground-samples-profiles.yaml`](contracts/overlays/playground-samples-profiles.yaml)**
- Add sample data the playground shows: an `unreachable` transcription service, and a `spanish-interviews` profile that uses it, to show what staff see when a service can't be reached
- Name the transcription package's files with `extends`, since the harness has a transcription-services registry of its own in the same domain

**[`contracts/overlays/state-overlay.yaml`](contracts/overlays/state-overlay.yaml)**
- Names its domain, `x-domain: intake`, and adds a `countyCode` field to `ApplicationWritable`, a sort field for it on the applications list, and its annotation: a field of the set's own, which intake itself doesn't know

### Mock data

**[`packages/intake/contracts/intake-mock-data.yaml`](packages/intake/contracts/intake-mock-data.yaml)**, **[`contracts/domains/eligibility/eligibility-mock-data.yaml`](contracts/domains/eligibility/eligibility-mock-data.yaml)** and **[`contracts/domains/transcription/transcription-transcripts-mock-data.yaml`](contracts/domains/transcription/transcription-transcripts-mock-data.yaml)**
- The records the mock starts with (see the mock server's [seed data](../blueprint-mock-server/docs/mock-server.md#seed-data)), each keyed by the schema it is an example of, such as `ApplicationExample1`
- A determination's `applicationId` names intake's sample application, so the relationship across domains resolves on a read
- Two transcripts: an interview being recorded, with a few lines, a dropped connection and a pause, and a closed typed chat with no transcription service

### Registries the packages leave empty

**[`contracts/domains/transcription/transcription-registry-transcript-subjects.yaml`](contracts/domains/transcription/transcription-registry-transcript-subjects.yaml)**, and decision support's **[`suggestion-authors`](contracts/domains/decision-support/decision-support-registry-suggestion-authors.yaml)**, **[`suggestion-categories`](contracts/domains/decision-support/decision-support-registry-suggestion-categories.yaml)** and **[`suggestion-evidence-sources`](contracts/domains/decision-support/decision-support-registry-suggestion-evidence-sources.yaml)**
- What the transcription and decision-support packages' references may name in the harness: registries those packages leave empty, which the harness adds to as intake does (`packages/intake/contracts/intake-registry-suggestion-*.yaml`), each entry saying which resource it is, or for a category, which kind of record it's about

**[`contracts/domains/transcription/transcription-transcripts-registry-transcription-services.yaml`](contracts/domains/transcription/transcription-transcripts-registry-transcription-services.yaml)**
- Adds an entry to a registry the transcription package fills itself: `fake-secured`, a fake service behind sign-in, so the harness can show signing in without naming a real service. Its entries combine with the package's own
- The `fake-secured` profile uses it (`contracts/overlays/transcription-profiles.yaml`), and dev-browser-hybrid's routing answers its adapter's operations with [`adapters/fake-secured.js`](adapters/fake-secured.js), which sends a few set lines

### Policies

**[`packages/registries/contracts/platform-registry-policies.yaml`](packages/registries/contracts/platform-registry-policies.yaml)**
- Platform-level eligibility policy definitions, from a package intake and eligibility share. It names the package's own kind of registry, [`schemas/policies-schema.yaml`](packages/registries/contracts/schemas/policies-schema.yaml), which extends core's registry schema so every policy has a `citation`: a registry like any other, with entries of its own shape

**[`packages/registries/contracts/platform-registry-patterns.yaml`](packages/registries/contracts/platform-registry-patterns.yaml)**
- The contract patterns the harness's contracts exercise, which their annotations cite

### A contract type of a package's own

**[`packages/intake/contracts/schemas/checklist-schema.yaml`](packages/intake/contracts/schemas/checklist-schema.yaml)**, **[`packages/intake/validators/checklists.js`](packages/intake/validators/checklists.js)** and **[`contracts/domains/intake/intake-document-checklist.yaml`](contracts/domains/intake/intake-document-checklist.yaml)**
- Intake declares a checklist type, a schema the framework doesn't have, and the set writes a checklist of it, which the build checks against intake's schema as type `custom`. Intake's validator checks what the schema can't, that each item's id is unique, and validation reports a duplicate as `@codeforamerica/blueprint-harness-intake/duplicate-item-id`. See [Contract Types](../blueprint-core/docs/guides/contract-types.md)

### Generators

Commands a package or the set lists in its `blueprint.yaml`, each run in the phase it names, which add to the build. See [Contract Packages](../blueprint-core/docs/guides/contract-packages.md#adding-to-the-build).

**[`packages/intake/generators/checklist-fields.js`](packages/intake/generators/checklist-fields.js)**, in the `build:load` phase
- Puts each intake checklist in intake's API. It returns two contracts, which join the set: a JSON Schema of the checklist's items, at intake's URL prefix (`https://contracts.codeforamerica.org/harness/intake/checklists/application-documents.yaml`), and an overlay adding `applicationDocumentsReceived` to `ApplicationWritable`, its schema a `$ref` to the first file's `#/$defs/Received`
- The field is in intake's API like any other: in the Explorer, the mock server and the clients

**[`packages/intake/generators/checklist-page.js`](packages/intake/generators/checklist-page.js)**, in the `build:validate` phase
- Writes a printable page of each checklist, once the set passes validation. A page isn't a contract, so it's only written. The harness replaces it (next)

**[`contracts/overlays/checklist-page.yaml`](contracts/overlays/checklist-page.yaml)** and **[`generators/checklist-page.js`](generators/checklist-page.js)**
- The harness's own page in place of intake's: the overlay names intake's `blueprint.yaml` with `extends` and removes its `build:validate` generator, and the harness's `blueprint.yaml` lists its own. Only the set's own overlays can change a package's `blueprint.yaml`, and they're applied as the build loads, before any generator runs
- The page is for people, not a contract, so it's written under the harness's own folder in the build's `dist`, `dist/@codeforamerica/blueprint-harness/`

**[`packages/intake/blueprint.yaml`](packages/intake/blueprint.yaml)**, its `settingsSchema`
- Intake takes a setting: `receivedOn`, the schema each checklist's field goes on. Its `blueprint.yaml` says so in its `settingsSchema`, the harness gives the setting under `packages` in its own `blueprint.yaml`, and intake's generator reads it as `settings`

**The Explorer**
- The harness lists `@codeforamerica/blueprint-explorer` in its `devDependencies` and gives its settings under `packages` in `blueprint.yaml`. Its generator makes the site in the build's `dist`, and `blueprint-portal` puts it together with the three releases in `generated/portal/`

### Shared schemas and components

**[`packages/intake/contracts/schemas/shared.yaml`](packages/intake/contracts/schemas/shared.yaml)** and **[`household.yaml`](packages/intake/contracts/schemas/household.yaml)**
- Schema types intake's API and rules use, such as `Address` and `Household`, kept with intake, the only domain that uses them. Error responses come from core's base contracts (`components/responses.yaml`), as in any contract set.

## Regenerating generated outputs

Generated outputs are committed to this repo as golden files. Regenerate them when contracts change or when a script is updated and the output diff is intentional.

```bash
node packages/blueprint-harness/scripts/regenerate.js
```

It builds the browser bundles the Explorer's site copies, then the contracts into `generated/build/`. It releases that build for each environment in `environments/` into `generated/release/`, and puts the Explorer's portal together from the build and the releases in `generated/portal/`. It writes `generated/bundled/` from the build with `blueprint-dereference`, and generates the clients, the Postman collection, the schemas and `generated/contracts.json` from dev-localhost's release.

Review the git diff before committing — a golden update should match an intentional contract or script change.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
