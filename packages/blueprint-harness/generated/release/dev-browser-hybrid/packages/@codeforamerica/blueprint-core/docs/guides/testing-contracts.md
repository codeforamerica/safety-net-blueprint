---
description: "Test a contract set: run its scenarios, try requests on the mock server, and test an API against it with Newman in CI."
---

# Testing Your Contracts

Three ways to test a contract set, each answering a different question:

- [Run a scenario](#run-a-scenario): do the parts of the system work together, step by step, toward a goal?
- [Try requests on the mock server](#try-requests-on-the-mock-server): does each API answer as you meant it to?
- [Test an API with a Postman collection](#test-an-api-with-a-postman-collection): does an API built to the contracts, or the mock, answer as they say?

The examples use the `tickets` project from
[Getting Started: Building a New Domain](../getting-started/new-domain-builders.md),
and run from its folder, the one with its `blueprint.yaml`. Each starts from a
[release](releasing.md) for your machine, the build with your machine's
addresses filled in:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-validate --spec=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
```

`blueprint-validate` checks the contracts fit together, including that every
step of a scenario calls an operation the contracts have. See
[Validation](../../../blueprint-cli/docs/validation.md).

## Run a scenario

A [scenario](../concepts/scenarios.md) is a sequence of requests toward a
goal, written in [Arazzo](https://spec.openapis.org/arazzo/latest.html). Each
step says what a correct answer looks like, so the same file is a test.
`blueprint-scaffold domain` writes one for a new domain,
`contracts/scenarios/tickets.arazzo.yaml`, that creates a ticket and reads it
back.

To walk through it a step at a time, put the Explorer's portal together and
open `portal/index.html` in a browser. Its Scenarios page runs each scenario
against a mock server running in the page:

```bash
npx blueprint-portal --build ./build --release ./release/local --out ./portal
```

To run scenarios in your own test suite, so CI fails when a step does, use the
mock server's `runScenario`. See the mock server's
[Scenarios](../../../blueprint-mock-server/docs/mock-server.md#scenarios) for
what it supports and an example.

To run one against a real implementation, use any tool that runs Arazzo. A
scenario that tells the mock server how to answer, such as with a stub, runs
against the mock server only.

How to write and organize scenarios is in
[Contract Files](../conventions/contract-files.md#scenarios).

## Try requests on the mock server

The [mock server](../../../blueprint-mock-server/docs/mock-server.md) answers
requests as the contracts say, with no code of your own. Start it on the
release:

```bash
npx blueprint-mock --spec=./release/local
```

In another terminal, send it requests:

```bash
curl -X POST http://localhost:1080/tickets/tickets \
  -H "Content-Type: application/json" \
  -d '{"name": "Printer jam"}'
```

It starts with the records in your `*-mock-data.yaml` files, called
[seed data](../../../blueprint-mock-server/docs/mock-server.md#seed-data).
`POST /mock/reset` empties every collection and clears all stubs, for a test
that starts from a known state, and `POST /mock/reseed` loads the seed data again. For tests in
code that call a running mock, see
[Tests against a running server](../../../blueprint-mock-server/docs/mock-server.md#tests-against-a-running-server).

## Test an API with a Postman collection

`blueprint-generate-postman-collection` writes a
[Postman](https://www.postman.com/) collection with a request for each API
operation, each with tests of what the contracts say comes back.
[Newman](https://github.com/postmanlabs/newman), Postman's command-line
runner, runs it. Requests for one record use the IDs in your seed data, so the
API under test needs the same records.

Try it against the mock server first, with the mock running:

```bash
npx blueprint-generate-postman-collection --spec=./release/local --out=./postman
npx newman run postman/postman-collection.json
```

The collection sends requests to `http://localhost:1080` unless you give
another address, as `--env-var "baseUrl=http://localhost:8080"`.

To test your API in CI on every change, generate the collection from a release
for the CI environment, start the API, and run Newman against it. See
[CI/CD for Backend](../../../blueprint-cli/docs/ci-cd-backend.md) for a
complete workflow, the collection's variables, and Newman's options.

## Commands

Every `blueprint-*` command and its options are in the CLI's
[Commands](../../../blueprint-cli/docs/commands.md). Add `--help` to any of
them for its options.
