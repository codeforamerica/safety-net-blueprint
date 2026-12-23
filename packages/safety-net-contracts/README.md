# @codeforamerica/blueprint-safety-net-contracts

> OpenAPI specs, state machines, event schemas, and overlays for safety net benefits programs — reference contracts for the Blueprint framework

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-safety-net-contracts.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-safety-net-contracts)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-safety-net-contracts.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

> **Reference contracts.** An example contract set, not a standard to adopt whole: a state adapts it with overlays, and keeps what fits.

## What It Is

A reference contract set, built on the Blueprint framework, for safety net benefits programs. It defines the API surface — data operations (REST), behavioral operations (RPC), events, and field metadata — as contract artifacts that states can adopt, customize with overlays, and build [adapters](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/adapters.md) against.

States don't fork this package. They install it, apply overlays to customize contracts for their context (renaming fields, removing fields they don't use, setting domain-specific defaults), and build and release them with the Blueprint CLI.

## Installation

```bash
npm install @codeforamerica/blueprint-safety-net-contracts
```

## What's Included

Contract artifacts are organized under `src/` by domain:

| Domain | Contracts |
|--------|-----------|
| **Intake** | Applications, household members and their income, assets and expenses, programs applied for, verifications, interview, caseworker review |
| **Eligibility** | Determinations and per-program, per-person decisions; expedited screening and determination through an adapter |
| **Case Management** | Cases and their members, with an assigned worker |
| **Client Management** | Person records; matching not built yet |
| **Document Management** | Documents, their versions and types, and links to the records they support |
| **Workflow** | Tasks and queues: routing, assignment, review, escalation and SLA tracking |
| **Data Exchange** | Calls to outside verification services, through an [adapter](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/adapters.md) |
| **Scheduling** | Appointments |
| **Communication** | No API yet; declares the event a sent notice will send |
| **Platform** | Cross-resource search and the policy citations registry |
| **Identity & Access** | Users and their roles |

Every domain has an OpenAPI spec (`*-openapi.yaml`), and most a schema file (`*-schema.yaml`). Some have more, among them:

- **State machine** (`*-state-machine.yaml`) — lifecycle states, actions, guards and the events each handles: intake, eligibility and workflow
- **Annotations** (`*-annotations.yaml`) — field-level program context and policy citations: intake; intake and client management also have `*-annotations-docs.yaml`
- **Compositions** (`intake-compositions.yaml`) — the caseworker review view and its per-section progress: intake
- **Events** (`*-asyncapi.yaml`) — events no resource or state machine generates: client management, communication, data exchange, document management, eligibility. The build generates the rest.
- **Config** (`*-config.yaml`) — queues (workflow), services (data exchange), document types (document management); workflow also has SLA types and metrics
- **Adapter spec** (`*-adapter-openapi.yaml`) — the calls a domain makes to an outside system, through an [adapter](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/adapters.md): eligibility and data exchange
- **Overlays** (`src/overlays/`) — the package's own changes to the framework, such as its roles; the build applies them wherever the package is used

## Adopting the Blueprint

Install the package with the CLI and the mock server. In a repository with a `blueprint.yaml`, your `overlays/` and an environment file (the adoption guide below sets these up), build, release for an environment, then validate and mock the release. These commands need a `@codeforamerica/blueprint-cli` release newer than 0.6.0: 0.6.0 doesn't have `blueprint-build` or `blueprint-release`.

```bash
npm install --save-exact @codeforamerica/blueprint-safety-net-contracts
npm install @codeforamerica/blueprint-cli @codeforamerica/blueprint-mock-server

# The build applies the package's own overlays first, without being given
# them; its contracts don't validate without them. Then your overlays.
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build

# Fill in each domain's address for the environment: release/dev-localhost/
npx blueprint-release --spec=./build --out=./release \
  --env-variables=./environments/dev-localhost.env

npx blueprint-validate --spec=./release/dev-localhost
npx blueprint-mock --spec=./release/dev-localhost
```

See [Adopting the Safety Net Contracts](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/safety-net-contracts/docs/guides/adopting.md) for the full walkthrough and the [Overlay Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/overlay-guide.md) for overlay authoring.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/safety-net-contracts/CHANGELOG.md) for release history.

## Documentation

See the [Safety Net Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
