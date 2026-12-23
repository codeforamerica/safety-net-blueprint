# Testing Guide

## Overview

| Command | What it runs |
|---------|---------------|
| `npm test` | Everything below except preflight: the repository's own tests in `tests/`, every package's tests (the mock server's include its functional tests), then the integration tests |
| `npm run test:unit` | The mock server's unit tests only |
| `npm run test:functional` | The mock server's functional tests: its behavior against small fixture contract sets, through generated clients |
| `npm run test:integration` | The mock server and the safety-net contracts, run together over HTTP, with Postman collections run by Newman |
| `npm run preflight` | Run before a PR: regenerates the committed artifacts and checks them, then runs the tests, validation and package checks ([Preflight checks](#preflight-checks)) |

On a fresh clone, generate the TypeScript clients the integration tests read before running `npm test` or `npm run test:integration`:

```bash
npm run build
npm run release:local
npm run clients:typescript
```

## Unit tests

Each package keeps its tests in its own `tests/` folder, and `npm test` in a package runs them. Most run with Node's built-in test runner (`node --test`); the mock server and the safety-net contracts have a `tests/run-tests.js` that finds every `*.test.js` file in `tests/unit/` and runs each. None needs a running server.

```bash
npm test            # Every package's tests, then the integration tests
npm run test:unit   # The mock server's unit tests only
```

## Functional tests

The mock server's functional tests (`packages/blueprint-mock-server/tests/functional/`) build the fixture contract sets in `tests/functional/fixtures/`, release them, generate TypeScript clients from the release, start a mock server on it, and call it through the clients.

```bash
npm run test:functional
```

## Integration tests

```bash
npm run test:integration
```

This runs two suites, each starting a mock server and stopping it when done:

1. **`test:mock-server`** builds the safety-net contracts with their overlays, releases the build for `dev-localhost` (the mock server's addresses on this machine) into `packages/generated/release/dev-localhost`, and starts the mock on that release. It runs the tests in `packages/blueprint-mock-server/tests/integration/`, then each Postman collection in `packages/blueprint-mock-server/tests/integration/postman/` with Newman.
2. **`test:contracts`** starts the mock on the same release and runs the tests in `packages/safety-net-contracts/tests/integration/`: create, read, update and delete for every API it finds, state machine transitions, rule evaluation, each domain's regression tests, and a check of the generated TypeScript clients, which it reads from `packages/generated/clients/`. It doesn't generate them: run `npm run clients:typescript` first.

### Seed data

The mock is seeded from the release itself: the `*-mock-data.yaml` file beside each domain's contracts in `packages/safety-net-contracts/src/domains/`, which the build and release carry along. Each record is validated against its schema, so a record naming a schema that doesn't exist is an error, not a silent skip. `npm run validate:mock-data` runs the same check on its own.

The tests rely on these records:

- Foreign keys point to seeded records: cases and appointments name the people in `client-management-mock-data.yaml`, tasks name the queues in `workflow-mock-data.yaml`, and an application member names its application in `intake-mock-data.yaml`.
- The rule evaluation tests need queues named `snap-intake` and `general-intake` (`workflow-mock-data.yaml`). They look the queues up by name.

The state machine tests create their own task, so they don't depend on a seeded one.

## Testing against the mock server

For exploratory or manual testing, build, release and start the mock server:

```bash
npm run build
npm run release:local
npm run mock:start
```

It runs at `http://localhost:1080`, seeded from the release. `npm run mock:reset` puts the seed data back. See the [Mock Server Guide](../../packages/blueprint-mock-server/docs/mock-server.md) for its endpoints, search and filtering, and state machine operations.

### Postman collection

To generate a Postman collection from the local release and run it with Newman against a running mock:

```bash
npm run postman:generate
npx newman run packages/generated/postman --env-var baseUrl=http://localhost:1080
```

`postman:generate` writes the collection to `packages/generated/postman`, which is a file unless a folder of that name already exists; then it writes `postman-collection.json` inside it, and that's the path to give Newman.

The collection covers every API's create, read, update and delete operations and its state machine operations. You can also import it into Postman.

## Scenarios

A scenario is an [Arazzo](https://spec.openapis.org/arazzo/latest.html) file (`*.arazzo.yaml`), a sequence of API calls that shows parts of the system working together. The ones tested here are in the test harness, `packages/blueprint-harness`: a sample contract set the tooling's tests use. When to write one is in [contract-files.md](../../packages/blueprint-core/docs/conventions/contract-files.md#scenarios). `harness-scenarios.test.js`, among the mock server's unit tests, runs every harness scenario against a fresh mock, so CI fails when a step does. What the mock's runner supports, and how to write steps, is in the [mock server guide](../../packages/blueprint-mock-server/docs/mock-server.md#scenarios).

## Preflight checks

Before creating a PR, always run:

```bash
npm run preflight
```

This runs, in sequence ([`scripts/preflight.sh`](../../scripts/preflight.sh)): artifact generation (the build, release, clients, browser bundles, Explorer and harness), a check that the committed generated artifacts are current, vendored dependency and test discovery checks, the tests of core, the CLI, the rules engine and the Explorer, validation of the contracts and their mock data, Postman generation, the mock server's tests and integration tests, the safety-net contracts' tests and integration tests, and package contents and changeset checks. All checks must pass.

## Adding new tests

A test writes only to a temporary folder of its own, such as one from `mkdtempSync(join(tmpdir(), ...))`, never into the committed generated folders (the harness's `generated/` and `packages/safety-net-explorer/`) or a package's `dist/`: other test suites read those at the same time, and a file appearing or disappearing under them makes those tests fail at random.

Every test file must be reachable from a test script: preflight's test discovery check fails on one that no script runs.

### New unit test

Add a `*.test.js` file to the package's `tests/` folder; for the mock server or the safety-net contracts, to `tests/unit/`. The runners find it by name.

### New integration test

Add a `*.test.js` file, or a case in an existing one, to `packages/safety-net-contracts/tests/integration/` for a test of the safety-net contracts, or to `packages/blueprint-mock-server/tests/integration/` for one of the mock server itself.

If the test needs new seed data, add records to the domain's `*-mock-data.yaml` under `packages/safety-net-contracts/src/domains/`.

### New API

The create, read, update and delete tests find every API in the release, so a new API gets them without new code. Give it at least one seed record with a valid `id`, `createdAt` and `updatedAt`.
