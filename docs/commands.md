# Repository Commands

The npm scripts for working in this repository. For the `npx blueprint-*` commands the CLI installs, see the CLI's [Commands](../packages/blueprint-cli/docs/commands.md). Most scripts are in the root `package.json`, and run a command from `blueprint-cli` or `blueprint-mock-server` on the safety-net contracts, with the folders the root `package.json` names in its `config`.

## Quick Reference

| Command | Description |
|---------|-------------|
| `npm run build` | Build the safety-net contracts |
| `npm run release:local` | Release the build for `dev-localhost`, the mock server on this machine |
| `npm run validate` | Validate the local release |
| `npm start` | Start the mock server on the local release |
| `npm run mock:reset` | Reset the mock's data to the seed data |
| `npm test` | Run all tests |
| `npm run test:integration` | Run the integration tests |
| `npm run preflight` | Run all checks before creating a PR |
| `npm run changeset` | Add a changeset |

## Build and release

### `npm run build`

Builds the safety-net contracts (`packages/safety-net-contracts/blueprint.yaml`) with their overlays (`packages/safety-net-contracts/src/overlays`) into `packages/generated/build/`, with `blueprint-build`. The build is the same for every environment.

```bash
npm run build
```

Add another overlay, applied after those:

```bash
npm run build -- --overlay=path/to/overlay
```

See all flags:

```bash
node packages/blueprint-cli/scripts/build.js --help
```

### `npm run release:local`

Releases the build for `dev-localhost` into `packages/generated/release/dev-localhost/`, with `blueprint-release` and the values in `packages/safety-net-contracts/environments/dev-localhost.env`. Every command below that reads contracts reads this release.

```bash
npm run release:local
```

See [Build and Release](../packages/blueprint-core/docs/concepts/build-and-release.md).

## Validation

### `npm run validate`

Validates the local release in `packages/generated/release/dev-localhost/` with `blueprint-validate`: OpenAPI conformance and examples, `$ref`s, annotations, state machines and the other contract types against the APIs they name, and API design patterns, such as search and pagination parameters and list responses with `items`, `total`, `limit` and `offset` (a missing `hasNext` is a warning).

```bash
npm run validate
```

Run `npm run build` and `npm run release:local` first if the release is missing or stale. See the [Validation Guide](../packages/blueprint-cli/docs/validation.md) for every check.

### `npm run validate:mock-data`

Checks each seed record in the local release against its schema, without starting the mock server.

```bash
npm run validate:mock-data
```

## Generation

### `npx blueprint-scaffold`

[`blueprint-scaffold`](../packages/blueprint-cli/docs/commands.md#blueprint-scaffold) writes into a project, the folder with a `blueprint.yaml`. This repository's root has none, so run it in your own project, or start one and name it with `--out`:

```bash
npx blueprint-scaffold project --name my-tickets --out ../my-tickets
npx blueprint-scaffold domain tickets --resource Ticket --out ../my-tickets
```

### `npm run clients:typescript`

Generates TypeScript clients from the local release into `packages/generated/clients/`. The safety-net contracts' integration tests read them from there and don't generate them, so run this before `npm test` or `npm run test:integration` on a fresh clone.

```bash
npm run clients:typescript
```

### `npm run postman:generate`

Generates a Postman collection from the local release, written to `packages/generated/postman/postman-collection.json`. It covers every API's create, read, update and delete operations and its state machine operations. Run it with Newman against a running mock (`npm run mock:start`), or import it into Postman.

```bash
npm run postman:generate
npx newman run packages/generated/postman/postman-collection.json --env-var baseUrl=http://localhost:1080
```

### `npm run explorer:build`

Builds the Safety Net Explorer, its documentation and its portal, into `packages/safety-net-explorer/`, which is committed and published with GitHub Pages.

```bash
npm run explorer:build
```

### `npm run build:browser`

Builds a package's browser bundle into its `dist/` folder, which isn't committed. `npm install` builds each one (the package's `prepare` script); run this after changing the package's source.

| Package | Bundle |
|---|---|
| `packages/blueprint-rules-engine` | `dist/browser.js`, the rules engine for a script tag |
| `packages/blueprint-mock-server` | `dist/blueprint-mock-server.esm-browser.js`, the mock's client and server as one ES module |
| `packages/blueprint-explorer` | `dist/try-it-mock.js`, the mock server the Explorer's pages run; rebuild it after a change to the mock server too |

```bash
npm run build:browser --workspace=packages/blueprint-rules-engine
```

### `npm run regenerate` (harness)

Regenerates everything committed in `packages/blueprint-harness/generated/`: the rules engine's and the Explorer's browser bundles, then the harness's build, its releases, its Explorer portal, the dereferenced build, clients, Postman collection, JSON schemas and contracts artifact. Run it after a change that alters any of them; preflight runs it and stops if the result differs from what's committed.

```bash
npm run regenerate --workspace=packages/blueprint-harness
```

### `npm run mock:seed`

Generates sample records for every API in the local release into `packages/generated/mock-data/`. Add `-- --count=N` for N records per resource (default 2).

```bash
npm run mock:seed
```

## Mock server

### `npm start`

Starts the mock server on the local release (`npm run release:local`), seeded from the release, for exploratory or manual testing. See the [Mock Server Guide](../packages/blueprint-mock-server/docs/mock-server.md) for its endpoints, search and filtering, and state machine operations.

```bash
npm start
```

Default: http://localhost:1080

### `npm run mock:start`

The same as `npm start`.

```bash
npm run mock:start
```

See all flags, such as `--store=memory` and `--detach`:

```bash
node packages/blueprint-mock-server/cli/server.js --help
```

### `npm run mock:stop`

Stops the process listening on the mock server's port (`MOCK_SERVER_PORT`, 1080 by default), such as a mock server started in the background with `--detach`.

```bash
npm run mock:stop
```

### `npm run mock:setup`

Creates the mock's databases and seeds them, without starting the server.

```bash
npm run mock:setup
```

### `npm run mock:reset`

Clears all data and reseeds it from the seed data.

```bash
npm run mock:reset
```

## Tests

Each package keeps its tests in its own `tests/` folder, and `npm test` in a package runs them, such as `npm test --workspace=packages/blueprint-core`. Most run with Node's built-in test runner (`node --test`); the mock server and the safety-net contracts have a `tests/run-tests.js` that finds every `*.test.js` file in `tests/unit/` and runs each. No unit test needs a running server.

On a fresh clone, generate the TypeScript clients the integration tests read before running `npm test` or `npm run test:integration`:

```bash
npm run build
npm run release:local
npm run clients:typescript
```

To test your own contracts rather than this repository's, see [Testing Your Contracts](../packages/blueprint-core/docs/guides/testing-contracts.md).

### `npm test`

Runs everything but preflight: the repository's own tests in `tests/`, then every package's tests (the mock server's include its functional tests), then the integration tests.

```bash
npm test
```

### `npm run test:unit`

Runs the mock server's unit tests only. Among them, `harness-scenarios.test.js` runs every [scenario](../packages/blueprint-core/docs/concepts/scenarios.md) in the test harness, `packages/blueprint-harness`, against a fresh mock, so CI fails when a step does. The harness is a sample contract set the tooling's tests use.

```bash
npm run test:unit
```

### `npm run test:functional`

Runs the mock server's functional tests, in `packages/blueprint-mock-server/tests/functional/`: its behavior against small fixture contract sets, through generated clients. They build the fixture sets in `tests/functional/fixtures/`, release them, generate TypeScript clients from the release, start a mock server on it, and call it through the clients.

```bash
npm run test:functional
```

### `npm run test:integration`

Runs the mock server and the safety-net contracts together over HTTP, as two suites, `test:mock-server` and then `test:contracts`. Each starts a mock server and stops it when done.

```bash
npm run test:integration
```

1. **`test:mock-server`** builds the safety-net contracts with their overlays, releases the build for `dev-localhost` into `packages/generated/release/dev-localhost`, and starts the mock on that release. It runs the tests in `packages/blueprint-mock-server/tests/integration/`, then each Postman collection in `packages/blueprint-mock-server/tests/integration/postman/` with Newman.
2. **`test:contracts`** starts the mock on the same release and runs the tests in `packages/safety-net-contracts/tests/integration/`: create, read, update and delete for every API it finds, state machine transitions, rule evaluation, each domain's regression tests, and a check of the generated TypeScript clients, which it reads from `packages/generated/clients/`. It doesn't generate them: run `npm run clients:typescript` first.

#### Seed data

The mock is seeded from the release itself: the `*-mock-data.yaml` file beside each domain's contracts in `packages/safety-net-contracts/src/domains/`, which the build and release carry along. Each record is validated against its schema, so a record naming a schema that doesn't exist is an error, not a silent skip. `npm run validate:mock-data` runs the same check on its own.

The tests rely on these records:

- Foreign keys point to seeded records: cases and appointments name the people in `client-management-mock-data.yaml`, tasks name the queues in `workflow-mock-data.yaml`, and an application member names its application in `intake-mock-data.yaml`.
- The rule evaluation tests need queues named `snap-intake` and `general-intake` (`workflow-mock-data.yaml`). They look the queues up by name.

The state machine tests create their own task, so they don't depend on a seeded one.

### `npm run preflight`

Always run it before creating a PR. It runs every check, in sequence ([`scripts/preflight.sh`](../scripts/preflight.sh)), and all must pass. It stops at the first failure of most steps.

1. Clear `packages/generated/`, then regenerate the committed artifacts: build, release, clients, browser bundles, the Safety Net Explorer and the harness
2. Check that the committed artifacts match what was just generated
3. Check the vendored dependencies, and that every test file is reachable from a test script
4. Run the tests of core, the CLI, the rules engine and the Explorer
5. Validate the contracts, then their seed data
6. Generate the Postman collection
7. Run the mock server's tests and integration tests
8. Run the safety-net contracts' tests and integration tests
9. Check package contents, the changeset config, and which packages each changeset names

```bash
npm run preflight
```

### Adding tests

A test writes only to a temporary folder of its own, such as one from `mkdtempSync(join(tmpdir(), ...))`, never into the committed generated folders (the harness's `generated/` and `packages/safety-net-explorer/`) or a package's `dist/`: other test suites read those at the same time, and a file appearing or disappearing under them makes those tests fail at random.

Every test file must be reachable from a test script: preflight's test discovery check fails on one that no script runs.

- **A unit test:** add a `*.test.js` file to the package's `tests/` folder; for the mock server or the safety-net contracts, to `tests/unit/`. The runners find it by name.
- **An integration test:** add a `*.test.js` file, or a case in an existing one, to `packages/safety-net-contracts/tests/integration/` for a test of the safety-net contracts, or to `packages/blueprint-mock-server/tests/integration/` for one of the mock server itself. If it needs new seed data, add records to the domain's `*-mock-data.yaml` under `packages/safety-net-contracts/src/domains/`.
- **A new API:** the create, read, update and delete tests find every API in the release, so a new API gets them without new code. Give it at least one seed record with a valid `id`, `createdAt` and `updatedAt`.

## Rules evaluation

### `npx blueprint-evaluate`

Evaluates one of the harness's compiled rulesets against its examples. See [`blueprint-evaluate`](../packages/blueprint-cli/docs/commands.md#blueprint-evaluate) for its options and output.

```bash
npx blueprint-evaluate \
  --spec=packages/blueprint-harness/generated/build/domains/eligibility/eligibility-expeditedSnap-graph.yaml \
  --examples=packages/blueprint-harness/contracts/domains/eligibility/eligibility-rules-examples.yaml
```

See [Rules Contracts](../packages/blueprint-core/docs/concepts/rules-contracts.md) for the evaluation model and contract format.

## Releases

### `npm run changeset`

Adds a changeset, the description of a change that becomes its CHANGELOG entry. It prints guidance, then opens the Changesets CLI. See [CONTRIBUTING.md](../CONTRIBUTING.md).

```bash
npm run changeset
```

`npm run changeset:version` previews the version bumps and CHANGELOG entries locally; see [CONTRIBUTING.md](../CONTRIBUTING.md#adding-a-changeset) before running it.

## Environment variables

The mock server reads `MOCK_SERVER_HOST`, `MOCK_SERVER_PORT`, `MOCK_STORE` and `SKIP_VALIDATION`; see the mock server's [Configuration](../packages/blueprint-mock-server/docs/mock-server.md#configuration). `POSTMAN_BASE_URL` sets the base URL of a generated Postman collection; see [`blueprint-generate-postman-collection`](../packages/blueprint-cli/docs/commands.md#blueprint-generate-postman-collection).

```bash
MOCK_SERVER_HOST=0.0.0.0 MOCK_SERVER_PORT=8080 npm run mock:start
```

## Chaining commands

```bash
# Build, release, then validate
npm run build && npm run release:local && npm run validate

# Reset and start
npm run mock:reset && npm start

# Build, release, generate clients, run all tests
npm run build && npm run release:local && npm run clients:typescript && npm test
```
