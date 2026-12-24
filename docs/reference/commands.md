# Command Reference

The npm scripts and commands for working in this repository. Most scripts are in the root `package.json`, and run a command from `blueprint-cli` or `blueprint-mock-server` on the safety-net contracts, with the folders the root `package.json` names in its `config`.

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

See [Build and Release](../../packages/blueprint-core/docs/concepts/build-and-release.md).

## Validation

### `npm run validate`

Validates the local release in `packages/generated/release/dev-localhost/` with `blueprint-validate`: OpenAPI conformance and examples, `$ref`s, annotations, state machines and the other contract types against the APIs they name, and API design patterns, such as search and pagination parameters and list responses with `items`, `total`, `limit` and `offset` (a missing `hasNext` is a warning).

```bash
npm run validate
```

Run `npm run build` and `npm run release:local` first if the release is missing or stale. See the [Validation Guide](../../packages/blueprint-cli/docs/validation.md) for every check.

### `npm run validate:mock-data`

Checks each seed record in the local release against its schema, without starting the mock server.

```bash
npm run validate:mock-data
```

## Generation

### `npx blueprint-scaffold`

Starts a project, a domain, a resource or a state machine. See [`blueprint-scaffold`](../../packages/blueprint-cli/README.md#blueprint-scaffold). It writes into a project, the folder with the project's `blueprint.yaml`. This repository's root has none, so run it in your own project, or start one and name it with `--out`:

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

Generates a Postman collection from the local release, written to `packages/generated/postman/postman-collection.json`.

```bash
npm run postman:generate
```

### `npm run explorer:build`

Builds the Safety Net Explorer, its documentation and its portal, into `packages/safety-net-explorer/`, which is committed and published with GitHub Pages.

```bash
npm run explorer:build
```

### `npm run build:browser` (rules engine)

Builds the rules engine's browser bundle, `packages/blueprint-rules-engine/dist/browser.js`, which isn't committed. `npm install` builds it (the package's `prepare` script); run this after changing the engine's source.

```bash
npm run build:browser --workspace=packages/blueprint-rules-engine
```

### `npm run mock:seed`

Generates sample records for every API in the local release into `packages/generated/mock-data/`. Add `-- --count=N` for N records per resource (default 2).

```bash
npm run mock:seed
```

## Mock server

### `npm start`

Starts the mock server on the local release (`npm run release:local`).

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

See the [Testing Guide](../guides/testing.md) for what each suite covers.

### `npm test`

Runs the repository's own tests in `tests/`, then every package's tests, then the integration tests.

```bash
npm test
```

### `npm run test:unit`

Runs the mock server's unit tests.

```bash
npm run test:unit
```

### `npm run test:functional`

Runs the mock server's functional tests: it builds and releases its fixture contract sets, generates clients from them, and starts a mock on them.

```bash
npm run test:functional
```

### `npm run test:integration`

Runs `test:mock-server` and then `test:contracts`. Each starts the mock server and stops it when done.

```bash
npm run test:integration
```

- `test:mock-server` builds and releases the safety-net contracts, runs the mock server's integration tests, and runs its Postman collections with Newman.
- `test:contracts` runs the safety-net contracts' integration tests: create, read, update and delete for every API, state machine transitions, rule evaluation, regression tests, and the generated TypeScript clients, which it reads from `packages/generated/clients/` (`npm run clients:typescript`).

### `npm run preflight`

Runs every check, in sequence, before creating a PR ([`scripts/preflight.sh`](../../scripts/preflight.sh)). It stops at the first failure of most steps.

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

## Rules evaluation

### `npx blueprint-evaluate`

Evaluates a rules graph, a ruleset compiled by the build (`*-graph.yaml`), against inputs, with no mock server. Give the inputs as JSON with `--input`, or evaluate each example a rules examples file declares for the graph's ruleset with `--examples`.

```bash
npx blueprint-evaluate \
  --spec=packages/blueprint-harness/generated/build/domains/eligibility/eligibility-expeditedSnap-graph.yaml \
  --examples=packages/blueprint-harness/contracts/domains/eligibility/eligibility-rules-examples.yaml
```

It prints each fact's type, state and value, and exits 1 when any fact is in the `error` state:

```json
{
  "isLowIncome": { "type": "intermediate", "state": "complete", "value": true },
  "isExpeditedEligible": { "type": "output", "state": "complete", "value": true }
}
```

See [Rules Contracts](../../packages/blueprint-core/docs/concepts/rules-contracts.md) for the evaluation model and contract format.

## Releases

### `npm run changeset`

Adds a changeset, the description of a change that becomes its CHANGELOG entry. It prints guidance, then opens the Changesets CLI. See [CONTRIBUTING.md](../../CONTRIBUTING.md).

```bash
npm run changeset
```

`npm run changeset:version` previews the version bumps and CHANGELOG entries locally; see [CONTRIBUTING.md](../../CONTRIBUTING.md#adding-a-changeset) before running it.

## Environment variables

| Variable | Description | Default |
|----------|-------------|---------|
| `MOCK_SERVER_HOST` | Mock server bind host | `localhost` |
| `MOCK_SERVER_PORT` | Mock server port | `1080` |
| `MOCK_STORE` | Where the mock holds records: `sqlite` or `memory` | `sqlite` |
| `SKIP_VALIDATION` | Set to `true` to skip the mock's check of its seed data when it starts | unset |
| `POSTMAN_BASE_URL` | The base URL in a generated Postman collection | `http://localhost:1080` |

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
