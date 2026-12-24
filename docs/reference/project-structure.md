# Project Structure

Overview of the repository layout and file conventions.

## Directory Layout

The tree shows the main folders and files, not all of them.

This project uses npm workspaces, thirteen packages in all: the ten folders in `packages/` other than `generated/`, and the harness's three contract packages in `packages/blueprint-harness/packages/`.

```
safety-net-blueprint/
├── package.json                    # Root workspace config, command aliases, and generated folders (config)
├── index.html                      # Redirects GitHub Pages' root to the Safety Net Explorer
├── SECURITY.md                     # How to report a security problem
├── .github/workflows/              # ci.yml runs preflight; release.yml versions and publishes packages
├── .husky/pre-push                 # The git hook npm install sets up: checks committed generated files
├── .changeset/                     # Pending changesets
├── scripts/                        # Repo scripts: preflight.sh, generate-artifacts.sh, changeset checks
├── tests/                          # Repository checks: doc links, test discovery, package contents, changesets
│
├── packages/
│   │
│   ├── blueprint-core/             # Framework library (domain-agnostic)
│   │   ├── package.json
│   │   ├── blueprint.yaml          # The framework as a contract package: base-contracts/, at https://contracts.codeforamerica.org/core/
│   │   ├── base-contracts/         # The framework's contracts, known by https://contracts.codeforamerica.org/core/ URLs
│   │   │   ├── components/         # parameters.yaml, responses.yaml, pagination.yaml, security-schemes.yaml, …
│   │   │   ├── defs/               # Reusable definitions: events.yaml, enums.yaml, operations.yaml, extensions.yaml (each x- extension), …
│   │   │   ├── domains/            # platform: events, timers, registries and metrics
│   │   │   └── schemas/            # A schema for each kind of contract (state machine, rules, registry, config, blueprint.yaml, …)
│   │   ├── types.d.ts              # Public types
│   │   └── src/
│   │       ├── index.js            # Public entry point; browser.js is the /browser one
│   │       ├── discover.js         # Finds a set's files, the framework's and its contract packages'
│   │       ├── build.js            # The build's passes (build/ holds each)
│   │       ├── release/            # Releasing a build for one environment
│   │       ├── validate.js         # Validation (validator/ holds each check)
│   │       ├── generate.js         # generate() (generate/ holds each artifact)
│   │       ├── extract.js          # extract()
│   │       ├── manifest.js         # A build's .blueprint/manifest.yaml
│   │       └── overlay/            # Overlay resolution
│   │
│   ├── blueprint-cli/              # CLI scripts (domain-agnostic)
│   │   ├── package.json
│   │   ├── scripts/
│   │   │   ├── build.js            # blueprint-build: overlays, the framework and contract packages, URL rewriting
│   │   │   ├── release.js          # blueprint-release: releases a build for each environment, with its config
│   │   │   ├── dereference.js      # blueprint-dereference: a build or release with every $ref inlined
│   │   │   ├── validate.js         # Validator (all layers)
│   │   │   ├── bundle-contracts.js # A contract set as one file (contracts.json)
│   │   │   ├── scaffold.js         # blueprint-scaffold, its subcommands in scaffold/
│   │   │   ├── generate-ts-clients.js          # TypeScript client generation
│   │   │   └── generate-postman-collection.js  # Postman collection generation
│   │   └── tests/
│   │
│   ├── blueprint-mock-server/      # Mock API server (domain-agnostic)
│   │   ├── package.json
│   │   ├── src/                    # Server implementation
│   │   │   ├── handlers/           # CRUD, transition, search, upload and event-stream handlers
│   │   │   ├── stores/             # Store contract, SQLite and in-memory implementations
│   │   │   ├── state-machine-engine.js
│   │   │   ├── seeder.js
│   │   │   └── route-generator.js
│   │   ├── cli/                    # server.js, setup.js, reset.js, generate-mock-data.js, validate-mock-data.js
│   │   └── tests/
│   │       ├── unit/
│   │       ├── integration/
│   │       └── functional/
│   │
│   ├── blueprint-rules-engine/     # CEL evaluator for compiled rule graphs
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── index.js            # Entry point
│   │   │   └── evaluator.js        # evaluate()
│   │   ├── dist/                   # Not committed — built by "prepare" on install
│   │   │   └── browser.js          # Browser bundle (the /browser export)
│   │   └── tests/
│   │
│   ├── blueprint-explorer/         # Explorer: a contract package whose generator makes a site of a set's contracts
│   │   ├── blueprint.yaml          # Its settings schema and its build:validate generator
│   │   ├── contracts/schemas/      # portal-settings.yaml
│   │   ├── generators/site.js      # The site, in the build's dist
│   │   ├── bin/portal.js           # blueprint-portal: the site with each environment's release
│   │   ├── src/                    # One folder or file per page type: api-reference, state-machine-docs, try-it, …
│   │   └── tests/
│   │
│   ├── blueprint-harness/          # Private: sample contract set used to test the tooling
│   │   ├── blueprint.yaml          # Its contracts' folder (contracts) and settings, the explorer's among them
│   │   ├── contracts/              # domains, overlays, scenarios
│   │   ├── environments/           # A folder per environment: .env, overlay, routing.yaml, portal.yaml
│   │   ├── adapters/               # The routing's adapters, which environments share
│   │   ├── explorer/               # Its explorer's pages and sample audio
│   │   ├── packages/               # Contract packages the harness's set uses, each with package.json, blueprint.yaml and contracts/
│   │   │   ├── intake/             # Intake, which uses the two below (peerDependencies)
│   │   │   ├── document-management/
│   │   │   └── registries/         # The platform policies and patterns intake and eligibility both cite
│   │   └── generated/              # Its build, releases, portal, clients and the rest (committed)
│   │
│   ├── transcription/              # @codeforamerica/contracts-transcription: transcripts and live transcription sessions, a context as a contract package
│   │   ├── blueprint.yaml
│   │   ├── contracts/
│   │   ├── demos/                  # Its conversation demo, which the Explorer hosts
│   │   ├── docs/
│   │   └── tests/
│   │
│   ├── decision-support/           # @codeforamerica/contracts-decision-support: suggestions and the decisions on them, a context as a contract package
│   │   ├── blueprint.yaml
│   │   ├── contracts/
│   │   └── docs/
│   │
│   ├── safety-net-contracts/       # Safety-net domain contracts
│   │   ├── package.json
│   │   ├── blueprint.yaml          # Its contracts' folder (src) and URL prefix
│   │   ├── environments/           # Each environment's env file (dev-browser.env, dev-localhost.env)
│   │   ├── docs/                   # Each domain's architecture doc, concepts, guides and decision records
│   │   └── src/
│   │       ├── common/             # Cross-domain shared components and schemas
│   │       ├── domains/            # One subdirectory per domain
│   │       │   ├── case-management/
│   │       │   ├── client-management/
│   │       │   ├── communication/
│   │       │   ├── data-exchange/
│   │       │   ├── document-management/
│   │       │   ├── eligibility/
│   │       │   ├── identity-access/
│   │       │   ├── intake/
│   │       │   ├── platform/
│   │       │   ├── scheduling/
│   │       │   └── workflow/
│   │       └── overlays/           # Safety-net-level overlays
│   │           ├── common-enums.yaml # Shared enum overlays applied across domains
│   │           └── sign-in.yaml    # How callers sign in
│   │
│   ├── safety-net-explorer/        # Private: a set using safety-net-contracts and the explorer; its portal is committed here, and GitHub Pages serves it
│   │   ├── source/                 # The set itself, kept apart from the site it builds
│   │   │   ├── blueprint.yaml      # No contracts of its own (sources: []), and the explorer's settings
│   │   │   ├── authored/           # Its own pages for state leadership (the explorer's pages setting)
│   │   │   └── environments/       # Its portal settings for an environment of safety-net-contracts
│   │   ├── api-reference/
│   │   ├── data-dictionaries/
│   │   ├── state-machine-docs/
│   │   └── …                       # annotations-explorer, authored, context-map, event-catalog, mock
│   │
│   └── generated/                  # Not a package: generated output (gitignored)
│       ├── build/                  # npm run build
│       ├── release/dev-localhost/  # npm run release:local
│       ├── safety-net-explorer/    # npm run explorer:build: its build, releases and portal
│       ├── clients/                # npm run clients:typescript
│       ├── postman/                # npm run postman:generate
│       └── mock-data/              # npm run mock:seed
│
└── docs/                           # Working in this repository; each package's own docs are in its docs/
    ├── architecture/               # The target architecture, ideas, and the cross-cutting AI services design
    ├── conventions/                # architecture-docs.md and diagrams.md: how to write a domain's doc and its diagrams
    ├── guides/                     # testing.md
    └── reference/                  # commands.md and project-structure.md
```

## Domain Artifact Layout

Each domain under `packages/safety-net-contracts/src/domains/{domain}/` follows the same file naming convention:

```
domains/intake/
  intake-openapi.yaml            # OpenAPI spec (hand-authored or scaffolded)
  intake-state-machine.yaml      # State machine (transitions, guards, effects)
  intake-compositions.yaml       # Composite view endpoints
  intake-annotations.yaml        # Field annotation metadata
  intake-annotations-docs.yaml   # Annotation documentation
  intake-schema.yaml             # Shared domain schemas
  intake-mock-data.yaml          # Mock server seed data
```

Not every domain has every artifact — only the ones relevant to the domain. A domain may also have a hand-written `{domain}-asyncapi.yaml` for events not yet backed by a resource, as `communication-asyncapi.yaml` does, and a `{domain}-rules.yaml` rules contract.

The build adds `intake-events-asyncapi.yaml` to the build: every event the domain's resources and state machines send, generated from the API and each machine's `emits:`.

**Pattern:** `{domain}-{artifact-type}[-examples].{ext}`

| Artifact type | Suffix | Source |
|---|---|---|
| OpenAPI spec | `-openapi` | Hand-authored or scaffolded |
| State machine | `-state-machine` | Hand-authored or scaffolded |
| Compositions | `-compositions` | Hand-authored |
| Annotations | `-annotations` | Hand-authored |
| Async events | `-asyncapi` | Hand-authored, for events not yet backed by a resource |
| Generated events | `-events-asyncapi` | Generated by the build, from the API and state machines |
| Metrics | `-metrics` | Hand-authored |
| SLA types | `-sla-types` | Hand-authored |
| Mock data | `-mock-data` | Hand-authored |
| Rules contract | `-rules` | Hand-authored |
| Rules examples | `-rules-examples` | Hand-authored |

## Workspaces

| Package | npm name | Purpose | Key Dependencies |
|---------|----------|---------|------------------|
| `blueprint-core` | `@codeforamerica/blueprint-core` | Framework library and the framework's contracts | `js-yaml`, `ajv`, `@bufbuild/cel`, `@apidevtools/json-schema-ref-parser` |
| `blueprint-cli` | `@codeforamerica/blueprint-cli` | CLI scripts | `blueprint-core`, `blueprint-rules-engine`, `@hey-api/openapi-ts`, `esbuild` |
| `blueprint-mock-server` | `@codeforamerica/blueprint-mock-server` | Mock API server | `blueprint-core`, `blueprint-rules-engine`, `better-sqlite3` (only the SQLite store loads it) |
| `blueprint-rules-engine` | `@codeforamerica/blueprint-rules-engine` | CEL evaluator + browser bundle | `blueprint-core`, `@bufbuild/cel` |
| `blueprint-explorer` | `@codeforamerica/blueprint-explorer` | Explorer site builder | `blueprint-core`, `blueprint-rules-engine`, `esbuild`, `marked` |
| `blueprint-harness` | `@codeforamerica/blueprint-harness` | Sample contracts for the tooling's tests (private) | its three contract packages, `contracts-transcription`, `contracts-decision-support` |
| `blueprint-harness/packages/*` | `@codeforamerica/blueprint-harness-intake`, `-document-management`, `-registries` | The harness's contexts as contract packages (private) | intake: `blueprint-core`, the other two and `contracts-decision-support` (peerDeps) |
| `transcription` | `@codeforamerica/contracts-transcription` | The transcription context | `blueprint-core` (peerDep) |
| `decision-support` | `@codeforamerica/contracts-decision-support` | The decision support context | `blueprint-core` (peerDep) |
| `safety-net-contracts` | `@codeforamerica/blueprint-safety-net-contracts` | Domain contracts | `blueprint-mock-server`; `blueprint-cli` (devDep) |
| `safety-net-explorer/source` | `@codeforamerica/blueprint-safety-net-explorer` | The safety net's Explorer site (private) | `blueprint-explorer`, `blueprint-safety-net-contracts` (devDeps) |

### Framework vs. Domain Separation

`blueprint-core`, `blueprint-cli`, `blueprint-mock-server`, `blueprint-rules-engine` and `blueprint-explorer` are domain-agnostic. They have no knowledge of safety-net schemas or domain structure. Any contract-driven project can depend on them.

`transcription` and `decision-support` are contexts any contract set can use, each a contract package of its own. The framework depends on neither.

`safety-net-contracts` contains everything specific to the safety net benefits domain — OpenAPI specs, state machines, overlays, annotations, and seed data. It uses `blueprint-cli` (as a dev dependency) to run the build pipeline and validation.

## Naming Conventions

### Files

| Type | Convention | Example |
|------|------------|---------|
| API specs | `{domain}-openapi.yaml` | `intake-openapi.yaml` |
| State machine | `{domain}-state-machine.yaml` | `workflow-state-machine.yaml` |
| Compositions | `{domain}-compositions.yaml` | `intake-compositions.yaml` |
| Annotations | `{domain}-annotations.yaml` | `intake-annotations.yaml` |
| Component schemas | kebab-case in `components/` | `components/parameters.yaml` |
| Scripts | kebab-case | `generate-ts-clients.js` |
| Tests | kebab-case + `.test` | `overlay-resolver.test.js` |

### OpenAPI Elements

| Element | Convention | Example |
|---------|------------|---------|
| URL paths | kebab-case | `/case-workers` |
| Path parameters | camelCase | `{caseWorkerId}` |
| Query parameters | camelCase | `?sortOrder=desc` |
| Operation IDs | camelCase | `listCaseWorkers` |
| Schema names | PascalCase | `CaseWorker` |
| Property names | camelCase | `firstName` |

## Key Files

### Configuration

| File | Purpose |
|------|---------|
| `package.json` | Root workspace config and command aliases |
| `packages/*/package.json` | Package-specific dependencies and scripts |
| `packages/safety-net-contracts/blueprint.yaml` | Where its contracts are, and their URL prefix |
| `packages/blueprint-core/docs/conventions/` | Rules for writing contracts |

### Source of Truth

| File | Purpose |
|------|---------|
| `packages/safety-net-contracts/src/domains/*/{domain}-openapi.yaml` | Main API specifications |
| `packages/blueprint-core/base-contracts/` | The framework's contracts, named by `https://contracts.codeforamerica.org/core/` URLs |
| `packages/safety-net-contracts/src/overlays/` | Safety-net-level overlay configuration |

### Generated (Gitignored)

The root `package.json` names these folders once, in its `config`, and its scripts read them from there.

| Path | Purpose | Regenerate with |
|------|---------|-----------------|
| `packages/generated/build/` | The build | `npm run build` |
| `packages/generated/release/dev-localhost/` | The build released for `dev-localhost`, the mock server on this machine | `npm run release:local` |
| `packages/generated/clients/` | TypeScript clients | `npm run clients:typescript` |
| `packages/generated/postman/` | Postman collection | `npm run postman:generate` |
| `packages/generated/mock-data/` | Generated sample records, from the local release | `npm run mock:seed` |
| `packages/blueprint-mock-server/tests/functional/build/` and `released/` | Functional test fixtures, built and released | `npm run test:functional` |

## Adding New Resources

Scaffold a domain or a resource with [`blueprint-scaffold`](../../packages/blueprint-cli/docs/commands.md#blueprint-scaffold). It writes into the contracts folder a project's `blueprint.yaml` names; safety-net-contracts keeps each domain in a folder of its own under `src/domains/`, so move the files there.

## Adopting the Safety Net Contracts

State-specific overlays live in the state's own repository, not this one. See [Adopting the Safety Net Contracts](../../packages/safety-net-contracts/docs/guides/adopting.md) and the [Overlay Guide](../../packages/blueprint-core/docs/guides/overlay-guide.md).

A state's own set makes its settings in its own `blueprint.yaml`; see [Settings](../../packages/blueprint-core/docs/guides/contract-sets.md#settings).

## Testing

| Directory | Purpose |
|-----------|---------|
| `packages/blueprint-mock-server/tests/unit/` | Fast, isolated unit tests |
| `packages/blueprint-mock-server/tests/integration/` | End-to-end API tests against live mock server |
| `packages/blueprint-mock-server/tests/functional/` | Functional tests: build and release fixture contract sets, generate clients, start a mock, and call it |
| `packages/blueprint-cli/tests/` | CLI script tests (build, release, validate) |
| `packages/blueprint-core/tests/` | Core library tests |
| `packages/blueprint-explorer/tests/` | Explorer build tests |
| `packages/blueprint-rules-engine/tests/` | Rules engine tests |
| `packages/safety-net-contracts/tests/` | Tests of the safety-net contracts, and of clients and the mock built from them |
| `packages/transcription/tests/` | Transcription package tests |
| `tests/` | Repository checks: doc links, test discovery, package contents, changeset config, the published site |

```bash
npm test                  # Every workspace's tests, then the integration tests
npm run test:integration  # Mock server and safety-net-contracts integration tests
npm run test:functional   # Mock server functional tests
npm run preflight         # Full check before a PR: regenerate and check committed artifacts, every test, validation, Postman, package contents and changesets
```
