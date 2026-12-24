# Safety Net Blueprint

The blueprint is a framework for describing what a software system does, in files called [contracts](packages/blueprint-core/docs/concepts/contracts.md). Its tools check the contracts, make a website for exploring them, and provide a mock server, so you can try them out and build against them before the real system exists. See [What is the blueprint?](packages/blueprint-core/docs/getting-started/what-is-the-blueprint.md)

> **Stability:** All packages are at `0.x` — minor versions may include breaking changes until `1.0.0` is declared. Pin your versions if stability matters.

## About This Repository

Besides describing a system, the framework builds and releases its contracts for each place the system runs.

**Describing a system.** Contract types say what a system does, beyond what each API accepts and returns: state machines, rules, compositions, events, registries and metrics. They're built on OpenAPI, AsyncAPI, JSON Schema and [Arazzo](https://spec.openapis.org/arazzo/latest.html), a format for sequences of API calls, which the blueprint uses for [scenarios](packages/blueprint-core/docs/concepts/scenarios.md). Conventions say how to write contracts that fit together, and the methods of domain-driven design, an approach that divides a system into [domains](packages/blueprint-core/docs/concepts/domains.md) that each own their own words and data, say how to find the system's parts. The framework's own domain, the platform (events, timers, registries and metrics), is contracts every set can use, and domain packages such as transcription and decision support can be added to any set.

**Building and releasing.** Contracts come in packages, installed with npm. A contract set is built once: its packages' contracts and its own put together, its overlays applied, and checked. Validators and generators, commands in any language, check it and add to it. Then it's released for each environment, with that environment's addresses, sign-in and routing filled in. Documentation, clients and schemas come from the build or a release. See [Build and release](packages/blueprint-core/docs/concepts/build-and-release.md).

**Reference implementations.** The mock server, the rules engine and the Explorer's [portal](packages/blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page) (its documentation site with the contracts running in the page) run a release, so you can try and test the contracts before a real system exists. They're one way to do it, not a production system. Anything that does what the contracts say can replace them.

**The included example.** The Safety Net Contracts are an example contract set for safety net benefits programs, which an adopting state government adapts with overlays. Browse their diagrams and reference tools in their [Explorer](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/). Front-end packages for safety net applications built on them (a form engine, the safety harness and the harness designer) are in a separate repository, [codeforamerica/safety-net-harness](https://github.com/codeforamerica/safety-net-harness).

## Repository Structure

The monorepo separates domain-agnostic framework tooling from safety-net-specific contracts:

| Package | npm name | Role | Purpose |
|---------|----------|------|---------|
| `packages/blueprint-core` | `@codeforamerica/blueprint-core` | Tooling | Framework library: overlay resolution, validation, state machines, annotations |
| `packages/blueprint-cli` | `@codeforamerica/blueprint-cli` | Tooling | CLI scripts: `blueprint-build`, `blueprint-validate`, `blueprint-generate-ts-clients`, etc. |
| `packages/blueprint-explorer` | `@codeforamerica/blueprint-explorer` | Tooling | Documentation of a contract set, and a portal to try it (`blueprint-portal`) |
| `packages/transcription` | `@codeforamerica/contracts-transcription` | Domain package | Transcripts of conversations, and the sessions that transcribe them as they happen |
| `packages/decision-support` | `@codeforamerica/contracts-decision-support` | Domain package | Suggestions put in front of a person acting on a record, and their decision on each |
| `packages/safety-net-contracts` | `@codeforamerica/blueprint-safety-net-contracts` | Included example | Safety-net domain contracts: OpenAPI specs, state machines, overlays |
| `packages/blueprint-mock-server` | `@codeforamerica/blueprint-mock-server` | Reference implementation | Mock API server: `blueprint-mock`. For development and demos, not production |
| `packages/blueprint-rules-engine` | `@codeforamerica/blueprint-rules-engine` | Reference implementation | Evaluates rulesets, in Node or the browser |
| `packages/safety-net-explorer` | `@codeforamerica/blueprint-safety-net-explorer` (private) | Reference site | The Safety Net Contracts' Explorer, committed and published with GitHub Pages |
| `packages/blueprint-harness` | `@codeforamerica/blueprint-harness` (private) | Tests | A sample contract set the tooling's tests use |
| `packages/generated` | — | — | Generated artifacts: the build and release, TypeScript clients, Postman collection (gitignored) |

The framework packages (`blueprint-core`, `blueprint-cli`, `blueprint-mock-server`, `blueprint-rules-engine` and `blueprint-explorer`) are domain-agnostic: they can be used for any contract-driven project. `safety-net-contracts` uses `blueprint-cli` to build and validate its contracts, and `blueprint-core` as its framework.

## Getting Started

| You want to... | Start here |
|----------------|------------|
| Describe a system of your own, starting with one domain | [Building a New Domain](packages/blueprint-core/docs/getting-started/new-domain-builders.md) |
| Adopt the Safety Net Contracts and change them with overlays | [Safety Net Contracts](packages/safety-net-contracts/README.md), then [Adopting the Safety Net Contracts](packages/safety-net-contracts/docs/guides/adopting.md) |
| Explore the safety net data model and design | The [Safety Net Explorer](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/)'s data dictionaries |
| Work in this repository: run and write tests | The [Testing Guide](docs/guides/testing.md) |

See the [Overlay Guide](packages/blueprint-core/docs/guides/overlay-guide.md) for overlay authoring, and the [Rules Guide](packages/blueprint-core/docs/guides/rules-guide.md) for writing rulesets.

**Not a JavaScript developer?** You don't need to be. Node runs the tools, but contracts are YAML and your own checks can be in any language, such as Python or Ruby. See [Before you start](packages/blueprint-core/docs/getting-started/new-domain-builders.md#before-you-start).

## Quick Start

Try the included example:

```bash
npm install
npm run build
npm run release:local
npm start
```

`npm run build` builds the safety-net contracts, `npm run release:local` makes a release of them for this machine, and `npm start` starts the mock server on it.

The mock server runs at `http://localhost:1080`. To browse the APIs and try them, open the Safety Net Explorer, `packages/safety-net-explorer/index.html`, or [the same site online](https://codeforamerica.github.io/safety-net-blueprint/packages/safety-net-explorer/).

## Contributing

To run the tests, also generate the TypeScript clients the integration tests read: after the Quick Start's build and release, run `npm run clients:typescript`, then `npm test`. See the [Testing Guide](docs/guides/testing.md).

`npm install` also installs a git hook that runs before every push. The hook checks that the committed Explorer outputs and other generated files are up to date, and stops the push if they aren't. It doesn't run tests: run `npm run preflight` yourself before opening a PR. Use `git push --no-verify` to skip the hook for work-in-progress pushes.

If your change affects a published package, include a changeset before opening a PR. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidance on writing changeset descriptions and how the release process works.

## Commands

| Command | Description |
|---------|-------------|
| `npm start` | Start mock server |
| `npm run build` | Build the safety-net contracts, with their overlays |
| `npm run release:local` | Release the build for dev-localhost, the mock server on this machine |
| `npm run validate` | Validate the local release |
| `npm run explorer:build` | Build the Safety Net Explorer: its documentation and its portal |
| `npx blueprint-portal --build=BUILD --release=RELEASE --out=DIR` | Put a portal together from a build and its releases |
| `npm run mock:reset` | Reset the mock's data to the seed data |
| `npm test` | Run unit, workspace and integration tests |
| `npm run test:integration` | Run the integration tests, including Postman collections with Newman |

[All repository commands →](./docs/reference/commands.md) · [CLI commands →](./packages/blueprint-cli/docs/commands.md)

## Documentation

### Architecture
- [Contract-Driven Architecture](packages/blueprint-core/docs/concepts/contract-driven-architecture.md) — Which contracts a domain needs, and how they let each part of a system be built, tested and replaced on its own
- [Domain Design](packages/safety-net-contracts/docs/concepts/domain-design.md) — Domain organization, entities, data flow
- [API Architecture](packages/blueprint-core/docs/concepts/api-architecture.md) — API organization, operational concerns

### Guides
- [Adopting the Safety Net Contracts](packages/safety-net-contracts/docs/guides/adopting.md) — Set up a repository with the safety net contracts, overlays and CI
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
- [Testing Guide](./docs/guides/testing.md) — Test suites, seed data, and adding tests
- [Project Structure](./docs/reference/project-structure.md) — File layout and conventions
- [Troubleshooting](packages/blueprint-cli/docs/troubleshooting.md) — Common issues and solutions

## Changelogs

- [Core](./packages/blueprint-core/CHANGELOG.md)
- [CLI](./packages/blueprint-cli/CHANGELOG.md)
- [Mock Server](./packages/blueprint-mock-server/CHANGELOG.md)
- [Rules Engine](./packages/blueprint-rules-engine/CHANGELOG.md)
- [Explorer](./packages/blueprint-explorer/CHANGELOG.md)
- [Transcription](./packages/transcription/CHANGELOG.md)
- [Decision Support](./packages/decision-support/CHANGELOG.md)
- [Safety Net Contracts](./packages/safety-net-contracts/CHANGELOG.md)

## Requirements

Node.js >= 22.11.0, to run the tools. You don't need to write JavaScript; see [Before you start](packages/blueprint-core/docs/getting-started/new-domain-builders.md#before-you-start).

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
