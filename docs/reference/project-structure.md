# Project Structure

Overview of the repository layout and file conventions.

## Directory Layout

This project uses npm workspaces with seven packages:

```
safety-net-blueprint/
├── package.json                    # Root workspace config + command aliases
│
├── packages/
│   │
│   ├── blueprint-core/             # Framework library (domain-agnostic)
│   │   ├── package.json
│   │   ├── base-contracts/         # Shared OpenAPI components used by all domains
│   │   │   ├── components/         # parameters.yaml, responses.yaml, pagination.yaml, sla.yaml, adapter.yaml
│   │   │   └── schemas/            # events.yaml, enums.yaml, auth.yaml, identity.yaml
│   │   ├── schemas/                # JSON schemas for validating contract artifacts
│   │   │   └── config-schema.yaml  # Schema for overlay config.yaml files
│   │   └── src/                    # Library source
│   │       ├── overlay/            # Overlay resolution logic
│   │       ├── validation/         # OpenAPI loader, validator, pattern validator
│   │       ├── annotations.js      # Field annotation utilities
│   │       ├── bundle.js           # Spec bundling (inline $refs)
│   │       ├── compositions.js     # Composition endpoint generation
│   │       ├── relationships.js    # x-relationship resolver
│   │       └── state-machines.js   # State machine engine
│   │
│   ├── blueprint-cli/              # CLI scripts (domain-agnostic)
│   │   ├── package.json
│   │   ├── scripts/
│   │   │   ├── build.js            # The build: overlay pipeline + base:// ref rewriting
│   │   │   ├── release.js          # Releases a build for one environment
│   │   │   ├── resolve.js          # build.js's deprecated former name
│   │   │   ├── validate.js         # Consolidated validator (all layers)
│   │   │   ├── validate/           # Individual validators (openapi, refs, annotations, state-machines)
│   │   │   ├── scaffold-api.js     # New API scaffolding
│   │   │   ├── add-api-resource.js # Add resource to existing API
│   │   │   ├── generate-ts-clients.js          # TypeScript client generation
│   │   │   ├── generate-postman-collection.js  # Postman collection generation
│   │   │   └── generate-rpc-overlay.js         # RPC endpoint overlay generation
│   │   └── tests/
│   │
│   ├── blueprint-mock-server/      # Mock API server (domain-agnostic)
│   │   ├── package.json
│   │   ├── config.js               # Canonical path configuration (import paths from here)
│   │   ├── src/                    # Server implementation
│   │   │   ├── handlers/           # CRUD, transition, upload handlers
│   │   │   ├── stores/             # Store contract, SQLite and in-memory implementations
│   │   │   ├── state-machine-engine.js
│   │   │   ├── seeder.js
│   │   │   └── route-generator.js
│   │   ├── cli/                    # Server startup scripts
│   │   │   ├── server.js           # Main server process
│   │   │   └── generate-mock-data.js
│   │   └── tests/
│   │       ├── unit/
│   │       ├── integration/
│   │       └── functional/
│   │
│   ├── blueprint-rules-engine/     # CEL evaluator for compiled rule graphs
│   │   ├── package.json
│   │   ├── src/
│   │   │   ├── evaluator.js        # evaluate() — public API; EvalResult, Graph, toGraph internal
│   │   │   ├── cel.js              # CEL expression evaluator
│   │   │   └── fact-graph.js       # IRS FactGraph translator (parity testing)
│   │   ├── dist/                   # Not committed — built by "prepare" on install
│   │   │   └── browser.js          # Self-contained browser bundle (window.RulesEngine)
│   │   └── tests/
│   │
│   ├── blueprint-explorer/         # Explorer build tooling
│   │   └── build.js               # Generates safety-net-explorer/ HTML output
│   │
│   ├── safety-net-contracts/       # Safety-net domain contracts
│   │   ├── package.json
│   │   └── src/
│   │       ├── common/             # Cross-domain shared schemas
│   │       │   ├── components/     # Domain-specific shared components
│   │       │   └── schemas/        # Domain-specific shared schemas (policies, enums)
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
│   │       └── overlays/           # Safety-net-level overlay config
│   │           ├── config.yaml     # x-base, x-casing, x-pagination, x-relationship defaults
│   │           ├── common-enums.yaml # Shared enum overlays applied across domains
│   │           └── policies-schema.yaml
│   │
│   ├── safety-net-explorer/        # Built Explorer HTML output (committed)
│   │   ├── api-reference/
│   │   ├── data-dictionaries/
│   │   └── state-machine-docs/
│   │
│   └── generated/                  # Generated artifacts (gitignored, regenerated by pipeline)
│       ├── contracts/              # Resolved + bundled specs (output of npm run build)
│       ├── clients/                # TypeScript clients (output of npm run clients:typescript)
│       └── postman/                # Postman collection
│
└── docs/                           # Documentation
    ├── architecture/               # Architecture docs
    ├── getting-started/            # Persona-based onboarding
    ├── guides/                     # How-to guides
    └── reference/                  # Reference docs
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

**Pattern:** `{domain}-{artifact-type}[-{version}][-examples].{ext}`

| Artifact type | Suffix | Source |
|---|---|---|
| OpenAPI spec | `-openapi` | Hand-authored or scaffolded |
| OpenAPI examples | `-openapi-examples` | Hand-authored |
| State machine | `-state-machine` | Authored table (CSV) or hand-authored |
| Compositions | `-compositions` | Hand-authored |
| Annotations | `-annotations` | Hand-authored |
| Async events | `-asyncapi` | Generated from state machine |
| Rules contract | `-rules` | Hand-authored |
| Rules examples | `-rules-examples` | Hand-authored |

## Workspaces

| Package | npm name | Purpose | Key Dependencies |
|---------|----------|---------|------------------|
| `blueprint-core` | `@codeforamerica/blueprint-core` | Framework library | `js-yaml`, `ajv`, `@apidevtools/json-schema-ref-parser` |
| `blueprint-cli` | `@codeforamerica/blueprint-cli` | CLI scripts | `blueprint-core`, `@hey-api/openapi-ts`, `@redocly/cli` |
| `blueprint-mock-server` | `@codeforamerica/blueprint-mock-server` | Mock API server | `blueprint-core`, `express`, `better-sqlite3` (only the SQLite store loads it) |
| `blueprint-rules-engine` | `@codeforamerica/blueprint-rules-engine` | CEL evaluator + browser bundle | `js-yaml`, `cel-js` |
| `blueprint-explorer` | `@codeforamerica/blueprint-explorer` | Explorer build | `blueprint-core`, `blueprint-rules-engine` |
| `safety-net-contracts` | `@codeforamerica/blueprint-safety-net-contracts` | Domain contracts | `blueprint-cli` (devDep) |

### Framework vs. Domain Separation

`blueprint-core`, `blueprint-cli`, and `blueprint-mock-server` are domain-agnostic. They have no knowledge of safety-net schemas or domain structure. Any contract-driven project can depend on them.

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
| `packages/blueprint-mock-server/config.js` | Canonical path configuration for mock server scripts |
| `packages/safety-net-contracts/src/overlays/config.yaml` | Overlay pipeline configuration (x-base, x-casing, x-pagination, etc.) |
| `docs/conventions/` | API design pattern rules |

### Source of Truth

| File | Purpose |
|------|---------|
| `packages/safety-net-contracts/src/domains/*/{domain}-openapi.yaml` | Main API specifications |
| `packages/blueprint-core/base-contracts/` | Shared components referenced via `base://` |
| `packages/safety-net-contracts/src/overlays/` | Safety-net-level overlay configuration |

### Generated (Gitignored)

The root `package.json` names these folders once, in its `config`, and its scripts read them from there.

| Path | Purpose | Regenerate with |
|------|---------|-----------------|
| `packages/generated/build/` | The build | `npm run build` |
| `packages/generated/released/local/` | The build released with no environment | `npm run release:local` |
| `packages/generated/clients/` | TypeScript clients | `npm run clients:typescript` |
| `packages/generated/postman/` | Postman collection | `npm run postman:generate` |
| `packages/generated/mock-data/` | Generated sample records, from the local release | `npm run mock:seed` |
| `packages/blueprint-mock-server/tests/functional/build/` and `released/` | Functional test fixtures, built and released | `npm run test:functional` |

## Adding New Resources

Use the generator:

```bash
npm run api:new -- --name "benefits" --resource "Benefit"
```

This scaffolds a new domain spec in `packages/safety-net-contracts/src/domains/`.

## Adding State Overlays

State-specific overlays live in the state adopter's repository, not this repo. See [Overlay Guide](../guides/overlay-guide.md).

The safety-net-contracts package ships with a base `overlays/config.yaml` that configures the pipeline defaults (x-base, x-casing, x-pagination, x-relationship style). State overlays extend these defaults.

## Testing

| Directory | Purpose |
|-----------|---------|
| `packages/blueprint-mock-server/tests/unit/` | Fast, isolated unit tests |
| `packages/blueprint-mock-server/tests/integration/` | End-to-end API tests against live mock server |
| `packages/blueprint-mock-server/tests/functional/` | Full pipeline tests (build → bundle → start → request) |
| `packages/blueprint-cli/tests/` | CLI script tests (build, release, validate) |

```bash
npm test              # Unit tests (all workspaces)
npm run test:integration  # Integration tests
npm run preflight     # Full check: validate + unit + integration + postman
```
