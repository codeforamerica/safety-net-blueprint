# Safety Net Blueprint

A systems integration blueprint for safety net benefits programs, built on a reusable contract-driven development framework. Contract artifacts — OpenAPI specs, state machines, decision rules, metrics, and field metadata — define the full API surface for backend development. States adopt the blueprint, customize it with overlays, and build adapters to their vendor systems. Frontends develop against a mock server without waiting for a production backend.

> **Frontend harness packages** (form engine, safety harness, harness designer) live in a separate repository: [codeforamerica/safety-net-harness](https://github.com/codeforamerica/safety-net-harness).

> **Stability:** All packages are at `0.x` — minor versions may include breaking changes until `1.0.0` is declared. Pin your versions if stability matters.

**New here?** Browse all diagrams and reference tools in the [Explorer hub](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/).

## About This Repository

The blueprint is a framework for describing a system as contracts, and tools to build and release those contracts for each place the system runs.

**Describing a system.** Contract types say what a system does, beyond what each API accepts and returns: state machines, rules, compositions, events, registries and metrics. They're built on OpenAPI, AsyncAPI, JSON Schema and Arazzo. Conventions say how to write contracts that fit together, and domain-driven design's methods say how to find the system's parts. The framework's own domains, such as the platform and transcripts, are contracts every set can use.

**Building and releasing.** Contracts come in packages, installed with npm. A contract set is built once: its packages' contracts and its own put together, its overlays applied, and checked. Validators and generators, commands in any language, check it and add to it. Then it's released for each environment, with that environment's addresses, sign-in and routing filled in. Documentation, clients and schemas come from the build or a release. See [Build and release](packages/blueprint-core/docs/concepts/build-and-release.md).

**Reference implementations.** The mock server, the rules engine and the Explorer's portal run a release, so you can try and test the contracts before a real system exists. They're one way to do it, not a production system. Anything that does what the contracts say can replace them.

**Reference contracts.** The Safety Net Contracts are an example set for safety net benefits programs, which a state adapts with overlays.

## Repository Structure

The monorepo separates domain-agnostic framework tooling from safety-net-specific contracts:

| Package | npm name | Role | Purpose |
|---------|----------|------|---------|
| `packages/blueprint-core` | `@codeforamerica/blueprint-core` | Tooling | Framework library: overlay resolution, validation, state machines, annotations |
| `packages/blueprint-cli` | `@codeforamerica/blueprint-cli` | Tooling | CLI scripts: `blueprint-build`, `blueprint-validate`, `blueprint-generate-ts-clients`, etc. |
| `packages/blueprint-explorer` | `@codeforamerica/blueprint-explorer` | Tooling | Documentation of a contract set, and a portal to try it (`blueprint-portal`) |
| `packages/safety-net-contracts` | `@codeforamerica/blueprint-safety-net-contracts` | Reference contracts | Safety-net domain contracts: OpenAPI specs, state machines, overlays |
| `packages/blueprint-mock-server` | `@codeforamerica/blueprint-mock-server` | Reference implementation | Mock API server: `blueprint-mock`. For development and demos, not production |
| `packages/blueprint-rules-engine` | `@codeforamerica/blueprint-rules-engine` | Reference implementation | Evaluates rulesets, in Node or the browser |
| `packages/generated` | — | — | Generated artifacts: built specs, TypeScript clients, Postman collection (gitignored) |

`blueprint-core` and `blueprint-cli` are domain-agnostic — they can be used for any contract-driven project. `safety-net-contracts` depends on `blueprint-cli` and uses `blueprint-core` as its framework.

At the core of the blueprint is a domain-agnostic framework (`blueprint-core`) that implements the architectural patterns — contract-first API design, overlay-based customization, state machine-driven behavior, event-driven integration — as reusable tooling. The safety net contracts package applies these patterns to the safety net benefits domain. Other domains could use the same framework to build their own contract-driven systems.

## Adopting the Blueprint

To adopt the blueprint, create a repository, install the base packages, apply overlays to customize the contracts for your context, and point the CLIs at the build. See the [Setup Guide](./docs/guides/setup-guide.md) for the full walkthrough, the [Overlay Guide](packages/blueprint-core/docs/guides/overlay-guide.md) for overlay authoring, and the [Rules Guide](packages/blueprint-core/docs/guides/rules-guide.md) for writing rulesets.

## Getting Started

### Adopting the Safety Net Blueprint

| Role | You want to... | Start here |
|------|----------------|------------|
| **UX Designer** | Explore the data model and design reference | The [Explorer hub](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/)'s data dictionary |
| **Backend Developer** | Author contracts, validate specs, build production adapters | [Backend Developer Guide](./docs/getting-started/backend-developers.md) |
| **Frontend Developer** | Build UIs against REST and RPC APIs, use generated clients | [Frontend Developer Guide](./docs/getting-started/frontend-developers.md) |
| **Tester** | Run tests, write integration tests, test against the mock | [Tester Guide](./docs/getting-started/testers.md) |

### Building a new domain

Using the framework to define a new contract-driven API domain — whether extending safety net or building something in the same space? Start here: [Building a New Domain](packages/blueprint-core/docs/getting-started/new-domain-builders.md)

**Not a JavaScript developer?** You don't need to be. Node runs the tools, but contracts are YAML and your own checks can be in any language, such as Python or Ruby. See [If you don't work in JavaScript](packages/blueprint-core/docs/getting-started/new-domain-builders.md#if-you-dont-work-in-javascript).

## Quick Start

```bash
npm install

# Start the mock server
npm start
```

The mock server runs at `http://localhost:1080`. To browse the APIs and try them, open the Explorer's API reference: `packages/safety-net-explorer/index.html`, or the [Explorer hub](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/) online.

## Contributing

After cloning, run the one-time setup to install the pre-push git hook:

```bash
npm run setup:hooks
```

This installs a hook that runs before every push. The hook checks that the committed Explorer outputs and other generated files are up to date, and stops the push if they aren't. It doesn't run tests: run `npm run preflight` yourself before opening a PR. Use `git push --no-verify` to skip the hook for work-in-progress pushes.

If your change affects a published package, include a changeset before opening a PR. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidance on writing changeset descriptions and how the release process works.

## Commands

| Command | Description |
|---------|-------------|
| `npm start` | Start mock server |
| `npm run validate` | Validate OpenAPI specs |
| `npm run build -- --spec=<spec-dir> --overlay=<overlay-dir> --out=<out-dir>` | Build: apply overlays to base specs |
| `npm run release:local` | Release the build for dev-localhost, the mock server on this machine |
| `npm run explorer:build` | Build the Safety Net Explorer: its documentation and its portal |
| `npx blueprint-portal --build=<build> --release=<release> --out=<dir>` | Put a portal together from a build and its releases |
| `npm run api:new` | Scaffold a new API spec |
| `npm run mock:reset` | Reset database to example data |
| `npm test` | Run unit tests |
| `npm run test:integration` | Run integration tests (includes Postman/newman) |

[Full command reference →](./docs/reference/commands.md)

## Documentation

### Architecture
- [Contract-Driven Architecture](packages/blueprint-core/docs/concepts/contract-driven-architecture.md) — Contract artifacts, portability, adapter pattern
- [Domain Design](packages/safety-net-contracts/docs/concepts/domain-design.md) — Domain organization, entities, data flow
- [API Architecture](packages/blueprint-core/docs/concepts/api-architecture.md) — API organization, operational concerns

### Guides
- [Setup Guide](./docs/guides/setup-guide.md) — Set up a repository with overlays and CI
- [Overlay Guide](packages/blueprint-core/docs/guides/overlay-guide.md) — Customize contracts with overlays
- [Contract Packages](packages/blueprint-core/docs/guides/contract-packages.md) — Use other teams' contracts, and publish your own
- [Contract Types](packages/blueprint-core/docs/guides/contract-types.md) — Declare a kind of contract of your own, or shape a registry or config
- [Contract Sets](packages/blueprint-core/docs/guides/contract-sets.md) — A set's blueprint.yaml settings
- [Creating APIs](packages/blueprint-core/docs/guides/creating-apis.md) — Design new API specifications
- [Validation](packages/blueprint-cli/docs/validation.md) — Validate specs and fix errors
- [Mock Server](packages/blueprint-mock-server/docs/mock-server.md) — Run and query the mock server
- [Search syntax](packages/blueprint-core/docs/conventions/resources.md) — Search and filter syntax (`search_syntax`)

### Integration
- [API Clients](packages/blueprint-cli/docs/api-clients.md) — Generated TypeScript clients
- [CI/CD for Backend](packages/blueprint-cli/docs/ci-cd-backend.md) — Contract test your API implementation
- [CI/CD for Frontend](https://github.com/codeforamerica/safety-net-harness/blob/main/docs/integration/ci-cd-frontend.md) — Build and test frontend apps (in harness repo)

### Reference
- [Commands](./docs/reference/commands.md) — All available npm scripts
- [Project Structure](./docs/reference/project-structure.md) — File layout and conventions
- [Troubleshooting](packages/blueprint-cli/docs/troubleshooting.md) — Common issues and solutions

## Changelogs

- [Safety Net Contracts](./packages/safety-net-contracts/CHANGELOG.md)
- [Mock Server](./packages/blueprint-mock-server/CHANGELOG.md)

## Requirements

Node.js >= 22.11.0, to run the tools. You don't need to write JavaScript; see [If you don't work in JavaScript](packages/blueprint-core/docs/getting-started/new-domain-builders.md#if-you-dont-work-in-javascript).

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
