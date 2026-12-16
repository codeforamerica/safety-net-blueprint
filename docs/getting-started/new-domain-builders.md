# Getting Started: Building a New Domain

> **Status: Draft**

This guide is for developers who want to define a new contract-driven API domain — whether that's adding a domain to a safety net system, extending an existing domain, or building something new in the same space. It walks through standing up a domain from scratch using the blueprint framework tools: scaffolding a spec, validating it, and running a mock server that generates live endpoints directly from your contracts.

See also: [Contract-Driven Architecture](../architecture/contract-driven-architecture.md) | [Creating APIs](../guides/creating-apis.md) | [Overlay Guide](../guides/overlay-guide.md)

## What the Framework Gives You

| Package | What it provides |
|---------|-----------------|
| `@codeforamerica/blueprint-core` | Overlay resolution, OpenAPI validation, state machine engine, rules contract schema, annotations, compositions |
| `@codeforamerica/blueprint-cli` | CLI scripts: scaffold APIs, validate specs, build and release, generate clients, evaluate rulesets |
| `@codeforamerica/blueprint-mock-server` | Mock API server that auto-generates CRUD endpoints from OpenAPI specs and RPC endpoints from state machine YAML |
| `@codeforamerica/blueprint-rules-engine` | CEL evaluator for compiled rule graphs — runs identically in Node.js and the browser |

The framework is domain-agnostic. It doesn't know or care what your domain is — you bring the contracts, it provides the tooling.

## Prerequisites

- Node.js >= 22.11.0
- Git
- The blueprint contracts span several formats — you don't need to know all of them upfront, but you'll encounter them as you build:
  - **OpenAPI** — REST API specs and generated RPC endpoints
  - **JSON Schema** — shared entity types referenced across contract artifacts
  - **AsyncAPI / CloudEvents** — event definitions and schema for emitted domain events
  - **CEL (Common Expression Language)** — expressions in state machine guards, rules facts, and field conditions
  - **Dependency graphs** — the structure underlying rules contracts; facts declared as a DAG of CEL expressions

## If you don't work in JavaScript

You don't need to. Node runs the blueprint's tools, the way any command-line tool needs its runtime, but you never write JavaScript: contracts are YAML, and checks of your own can be in any language, such as Python or Ruby. What the tools produce, OpenAPI and JSON Schema, is read by your own language's tools, such as a Django or Rails app's.

To write a contract package of your own and publish it:

1. **Install Node** 22.11 or later, from [nodejs.org](https://nodejs.org/). That's all the JavaScript tooling you install by hand.
2. **Create the project:**

   ```bash
   npx -p @codeforamerica/blueprint-cli blueprint-scaffold-project --name @your-org/permits --url https://your-org.example/permits/ --out permits
   cd permits
   npm install --save-dev @codeforamerica/blueprint-cli
   ```

   This writes `blueprint.yaml`, `package.json` and a `contracts/` folder.
   - `--name` is the npm name other projects install it by. Use a scope your organization owns on npm.
   - `--url` is only for a package other projects use: the prefix another project's `$ref` names your files by. It's an identifier, not an address, so it needn't be a live site, but use a domain your organization controls. Leave it out for contracts no one else refers to.
   - `--out` is the folder to write to; the current folder if you leave it out.
   - `--help` explains each of these.
3. **Write your contracts** in `contracts/`.
4. **Add a check in your language,** if your contracts need one a schema can't state. It reads the contracts as JSON on stdin and writes what it found as JSON on stdout. List it in `blueprint.yaml`, and its folder in `package.json`'s `files`:

   ```yaml
   validators:
     - command: [python3, validators/checks.py]
   ```

   See [Checks across contracts](../guides/contract-types.md#checks-across-contracts) for what it reads and writes, with an example.
5. **Build and validate:**

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   npx blueprint-validate --spec=./build
   ```

   Validation runs your checks too, and fails if `package.json`'s `files` leaves out something the package needs, so it won't be missing from what you publish.
6. **Share it,** if other projects will use it. The simplest way needs no publishing at all: push the project to GitHub and tag a version, and another project installs it from there. When you're ready for a registry, publish to npm with two commands. Either way, that's the only npm you need to know.

   | Way | You run | Another project runs |
   |---|---|---|
   | From its Git repository | `git tag v0.1.0`, then `git push --tags` | `npm install github:your-org/permits#v0.1.0` |
   | npm | `npm login` once, then `npm publish` | `npm install @your-org/permits` |
   | GitHub Packages, for packages only your organization should see | `npm publish`, with your scope pointed at GitHub's registry in `.npmrc` | the same, with a GitHub token |

   To publish without anyone running npm by hand, have CI, such as a GitHub Action, run `npm publish` when you push a tag. See [Contract Packages](../guides/contract-packages.md#writing-a-package) for what else a package can declare.

## Setup

Install the framework packages into your project:

```bash
npm install @codeforamerica/blueprint-core \
            @codeforamerica/blueprint-cli \
            @codeforamerica/blueprint-mock-server \
            @codeforamerica/blueprint-rules-engine
```

## Suggested Project Structure

A suggested layout as you add domains:

```
my-project/
├── package.json
└── src/
    ├── domains/
    │   └── {domain}/
    │       ├── {domain}-openapi.yaml         # REST API spec (required)
    │       ├── {domain}-schema.yaml          # Domain entity schemas
    │       ├── {domain}-mock-data.yaml       # Seed data for the mock server
    │       ├── {domain}-state-machine.yaml   # Lifecycle and RPC operations (optional)
    │       ├── {domain}-annotations.yaml          # Field-level metadata (optional)
    │       ├── {domain}-compositions.yaml         # Composite resources (optional)
    │       ├── {domain}-rules.yaml                # Rules contract — facts as CEL expressions (optional)
    │       └── {domain}-rules-examples.yaml       # Example input scenarios for rules (optional)
    └── common/
        ├── components/                       # Shared OpenAPI components (parameters, responses, etc.)
        └── schemas/                          # Shared JSON Schema files reused across domains
```

The `{domain}-` file naming convention is a suggestion — most contracts support specifying artifact types directly, so you can name files however fits your project. Not every domain needs every artifact type; add files as the domain requires them.

`common/components/` is for OpenAPI-specific shared components. `common/schemas/` is for JSON Schema definitions — domain entity types and any shared schemas referenced by non-OpenAPI artifacts (state machines, annotations, compositions).

## Your First REST API

### 1. Scaffold the spec

```bash
npx blueprint-scaffold-api --name "permits" --domain "permits" --resource "Permit" --out ./src/domains/permits
```

This generates `permits-openapi.yaml` with full CRUD paths and schema variants (`Permit`, `PermitCreate`, `PermitUpdate`, `PermitList`). `--name` is the spec file name; `--domain` sets the `x-domain` field in the spec and defaults to `--name` if omitted.

The convention is to put all resources for a domain into a single spec file. You can split across multiple files if needed, as long as each spec declares its domain via `x-domain` in the `info` block.

The `x-domain` you give it is what makes `permits` a domain; there is no separate list to add it to. Every other file for the domain — schemas, mock data, a state machine — declares the same name as a top-level `domain`, and validation reports one naming a domain no OpenAPI, AsyncAPI or rules document declares, which is what catches a misspelled one.

### 2. Define your schemas

The scaffolded spec gives you the endpoint and schema structure, but not the domain fields — those are yours to define. Define domain entity schemas in JSON Schema for anything used by non-OpenAPI artifacts (state machines, annotations, compositions); OpenAPI specs can then reference those rather than redefine them. See [Creating APIs — Where to define the writable base](../guides/creating-apis.md#where-to-define-the-writable-base) for the recommended pattern.

### 3. Add more resources (optional)

To add a resource to an existing domain spec rather than creating a new one:

```bash
npx blueprint-add-api-resource --name "permits" --resource "Inspection" --out ./src/domains/permits
```

This merges new paths, schemas, and an example into the existing spec.

## Adding a Behavior Layer (optional)

If your domain involves stateful objects — things with a lifecycle that transitions through defined states — add a state machine YAML alongside your OpenAPI spec.

During the build, RPC endpoints are generated from the state machine and merged into the built OpenAPI spec — `POST /permits/{permitId}/submit`, `POST /permits/{permitId}/approve`, etc. The mock server enforces valid state transitions and rejects invalid ones. No additional code needed.

See [Contract-Driven Architecture — State Machine](../architecture/contract-driven-architecture.md#state-machine) for the format and examples.

### Roles

A guard names who may run an action in `actors:`, and every role it names must be in `RoleType`. The framework's `RoleType` has `readonly`, `readwrite`, `admin` and `system`; add your own roles with an overlay that appends them to its `enum`:

```yaml
# overlays/roles.yaml
overlay: 1.0.0
info: {title: Permit roles, version: 1.0.0}
extends: https://blueprint.codeforamerica.org/core/defs/enums.yaml
actions:
  - target: $.$defs.RoleType.enum
    description: Add the roles the permit state machine names.
    append: [inspector, permit_clerk]
```

Give the overlay to `blueprint-build` with `--overlay` (see [Building and releasing](#building-and-releasing)). Without it, validation reports each role a state machine names that `RoleType` doesn't have.

## Enriching Your Domain (optional)

### Annotations

Annotations attach field-level metadata to your schemas — any additional data you want to associate with a field and serve from the backend rather than hardcode in consumers. Examples: policy guidance, regulatory citations, verification requirements, contextual help text.

Annotations can be defined across one or more YAML files. Consumers retrieve and render whatever annotation types they find — annotations are exposed via generated TypeScript clients (see [Generating Clients and Collections](#generating-clients-and-collections) below).

See [Contract Metadata](../architecture/cross-cutting/contract-metadata.md) for how annotations are structured and linked to fields.

### Compositions

Compositions define composite resources that aggregate data from multiple APIs into a single response — useful when a consumer needs a unified view of records that live within the same domain. Compositions are defined declaratively and resolved by blueprint-core.

See [Resource Composition](../architecture/cross-cutting/resource-composition.md) for the format and examples.

### Rules

Rules contracts define domain logic as dependency graphs of named facts — eligibility criteria, screening probes, work requirement checks, income calculations, or any logic where the answer to "what do we need to know next?" depends on what's already known. The evaluator runs against partial data and returns not just what it resolved, but the specific inputs still needed to resolve what it couldn't. This makes progressive intake forms, adaptive interviews, and real-time eligibility screening possible without writing custom logic in every adapter.

Rules can be invoked three ways: as an `evaluate:` step in a state machine action, as a standalone POST endpoint every ruleset gets under its domain, or directly in the browser via `blueprint-rules-engine` — all returning the same evaluation contract. One ruleset, every context.

Test a ruleset from the command line without starting the mock server:

```bash
npm run evaluate -- --spec=src/domains/eligibility/eligibility-rules.yaml --input='{"household": {"monthlyIncome": 800}}'
```

See [Rules Contracts](../architecture/rules-contracts.md) for the full model, what partial evaluation enables, invocation modes, and validation rules.

## Settings (optional)

Settings apply across all your domains — relationship styles, the URL your events are from, the framework's capabilities you include. They go in a `blueprint.yaml` beside your `src/` directory, which names `src/` as where your contracts are:

```yaml
# blueprint.yaml
sources: [src]
relationships:
  style: expand
```

Build from it, so its settings apply:

```bash
npx blueprint-build --spec ./blueprint.yaml --overlay ./overlays --out ./build
```

See [Contract Sets: Settings](../guides/contract-sets.md#settings) for every setting.

## Using contract packages (optional)

A contract package is an npm package of another team's contracts, such as a context you build on. Install it as a dependency in your `package.json`, give your project a `blueprint.yaml` (as in [Settings](#settings-optional)), and build from the `blueprint.yaml`, which brings the package's contracts in beside yours. Refer to a package's files by their URLs, and change what it declares with an overlay. To share your own contracts the same way, publish them as a package.

See [Contract Packages](../guides/contract-packages.md) for using and writing one.

## Overlays (optional)

Overlays are YAML files that apply targeted patches to your specs without modifying the source files.

If you want to take an existing domain — say, document management — and adapt it for a different pattern or purpose, overlays let you patch the base spec without forking it. Overlays use the [OpenAPI Overlay Specification](https://github.com/OAI/Overlay-Specification) format with JSONPath targeting: modify a schema field, add states to a state machine, adjust a transition's guard, or remove endpoints that don't apply to your context.

Your base spec stays clean; the overlay captures only your customizations.

See [Overlay Guide](../guides/overlay-guide.md) for syntax and examples.

## Building and releasing

Once your contracts are in place, build them, once, with your overlays:

```bash
npx blueprint-build --spec ./src --overlay ./overlays --out ./build
```

With a `blueprint.yaml` ([Settings](#settings-optional), [Using contract packages](#using-contract-packages-optional)), give `--spec ./blueprint.yaml` instead.

Then release the build for an environment. A release is the build with one environment's config: the mock server, validators, and client generator take it. An environment is a folder. Its `.env` gives each context's address, which the build gives every API in it as `${INTAKE_URL}` for `intake`, and any other value that differs by environment. For the mock server on your machine:

```bash
# environments/dev-localhost/.env
INTAKE_URL=http://localhost:1080/intake
PLATFORM_URL=http://localhost:1080/platform
```

```bash
npx blueprint-release --spec ./build --environment ./environments/dev-localhost --out ./release
npx blueprint-validate --spec=./release/dev-localhost
```

Each release goes in a folder of its environment's name under `--out`.

Release names any context the env file is missing. See [Build and Release](../architecture/build-and-release.md#7-release) for an environment's overlay and values.

## Generating Clients and Collections

From your release, you can generate a typed TypeScript SDK and a Postman collection:

```bash
npx blueprint-generate-ts-clients --spec ./release/dev-localhost --out ./clients
npx blueprint-generate-postman-collection --spec ./release/dev-localhost --out ./postman
```

The TypeScript clients include typed access to annotations. See [API Clients](../guides/api-clients.md) for how to use them.

## Running the Mock Server

```bash
npx blueprint-mock --spec ./release/dev-localhost
```

The mock auto-discovers all `*-openapi.yaml` files in the release and creates live CRUD endpoints. RPC endpoints from state machines are included in the release and served automatically.

Resources are held in SQLite by default — one `.db` file per collection, so data survives a restart and can be inspected with the `sqlite3` CLI. Pass `--store=memory` (or set `MOCK_STORE=memory`) to hold everything in memory instead: faster, nothing left on disk, and nothing kept after the process exits. Either way the server clears and reseeds every collection at startup, so the difference is rarely visible in normal use.

To browse the API, add the explorer to your set's `devDependencies`:

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

Each build then has the explorer's site in `build/dist/@codeforamerica/blueprint-explorer/`: documentation of your contracts. To try them too, put the site together with your releases:

```bash
npx blueprint-portal --build ./build --release ./release/dev-localhost --out ./portal
```

Open `portal/index.html`. Its API reference sends each request to a mock running in the page, so it needs no server. See the explorer's README for its settings.

## Key Commands

| Command | What it does |
|---------|-------------|
| `blueprint-scaffold-api` | Generate a new OpenAPI spec with CRUD paths and schema variants |
| `blueprint-add-api-resource` | Add a resource to an existing domain spec |
| `blueprint-validate` | Validate specs: syntax, lint, patterns, cross-artifact consistency |
| `blueprint-build` | Merge overlays against base specs, generate RPC endpoints from state machines |
| `blueprint-generate-ts-clients` | Generate typed TypeScript clients from built specs |
| `blueprint-generate-postman-collection` | Generate a Postman collection |
| `blueprint-mock` | Start the mock server (auto-discovers `*-openapi.yaml`) |
| `blueprint-evaluate` | Evaluate a ruleset against inputs from the command line |
| `blueprint-release` | Release a build for an environment |
| `blueprint-dereference` | Copy a build or release with every `$ref` inlined |
| `blueprint-portal` | Put the explorer's site together with releases (`@codeforamerica/blueprint-explorer`) |

## Next Steps

- [Creating APIs](../guides/creating-apis.md) — Naming conventions, schema patterns, validation rules
- [Contract-Driven Architecture](../architecture/contract-driven-architecture.md) — The full conceptual picture: REST vs. RPC, behavioral contracts, the adapter pattern
- [Overlay Guide](../guides/overlay-guide.md) — Overlay syntax, JSONPath targeting, and the build pipeline
- [Contract Packages](../guides/contract-packages.md) — Using other teams' contracts, and publishing your own
- [Contract Sets](../guides/contract-sets.md) — Your `blueprint.yaml`'s settings
- [Mock Server](../guides/mock-server.md) — Seeding data, querying the mock, testing event-driven behavior
- [Explorer](../../packages/blueprint-explorer/README.md) — Generate a static reference site (API docs, state machine diagrams, event catalog) from your built specs and clients
- [Rules Contracts](../architecture/rules-contracts.md) — The dependency graph model, partial evaluation, invocation modes, and validation rules
