---
description: "Test a contract set: run its scenarios, try requests on the mock server, and test an API against it with Newman in CI."
---

# Testing Your Contracts

You test contracts as you test code, but before anyone writes the API: the
mock server answers as the contracts say, so a missing field or a wrong status
is still a change to a YAML file. Later, the same tests check an API built to
the contracts. Each way answers a different question:

- [Run a scenario](#run-a-scenario): do the parts of the system work together, step by step, toward a goal?
- [Try requests on the mock server](#try-requests-on-the-mock-server): does each API answer as you meant it to?
- [Test an API with a Postman collection](#test-an-api-with-a-postman-collection): does an API built to the contracts, or the mock, answer as they say?

The examples use the `tickets` project from
[Getting Started: Building a New Domain](../getting-started/new-domain-builders.md),
run from its folder, the one with its `blueprint.yaml`, and start from a [release](releasing.md) for your machine:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-validate --spec=./build    # the contracts fit together, and every scenario step calls an operation they have
npx blueprint-release --spec=./build --environment=./environments/local --out=./release   # the build with your machine's addresses filled in
```

[Validation](../../../blueprint-cli/docs/validation.md) lists every check.

## Run a scenario

A [scenario](../concepts/scenarios.md) is a sequence of requests toward a
goal, written in [Arazzo](https://spec.openapis.org/arazzo/latest.html). Each
step says what a correct answer looks like, so the same file is a test.

1. Start from the scenario `blueprint-scaffold domain` wrote, and add the
   steps that show what the domain does:

   ```yaml
   # contracts/scenarios/tickets.arazzo.yaml: its steps, less the caller header each sends
   steps:
     - stepId: create
       operationId: $sourceDescriptions.tickets.createTicket
       requestBody:
         payload:
           name: Example ticket
       successCriteria:
         - condition: $statusCode == 201      # what a correct answer looks like
       outputs:
         id: $response.body#/id               # kept for the next step
     - stepId: read
       operationId: $sourceDescriptions.tickets.getTicket
       parameters:
         - name: ticketId
           in: path
           value: $steps.create.outputs.id
       successCriteria:
         - condition: $statusCode == 200
         - condition: $response.body#/name == 'Example ticket'
   ```

   How to write and organize scenarios is in
   [Contract Files](../conventions/contract-files.md#scenarios).
1. Put the Explorer's portal together and open `portal/index.html`. Its
   Scenarios page runs each scenario a step at a time on a mock server in the
   page:

   ```bash
   npx blueprint-portal --build ./build --release ./release/local --out ./portal
   ```

For CI that fails when a step does, run scenarios in your test suite with the
mock server's `runScenario`
([Scenarios](../../../blueprint-mock-server/docs/mock-server.md#scenarios)).
Against a real implementation, use any tool that runs Arazzo; a scenario that
tells the mock how to answer, such as with a stub, runs on the mock only.

## Try requests on the mock server

The [mock server](../../../blueprint-mock-server/docs/mock-server.md) answers
requests as the contracts say, with no code of your own.

1. Start it on the release:

   ```bash
   npx blueprint-mock --spec=./release/local
   ```

1. In another terminal, send it requests:

   ```bash
   curl -X POST http://localhost:1080/tickets/tickets \
     -H "Content-Type: application/json" \
     -d '{"name": "Printer jam"}'

   # For a test that starts from a known state:
   curl -X POST http://localhost:1080/mock/reset    # empties every collection and clears all stubs
   curl -X POST http://localhost:1080/mock/reseed   # loads the seed data again
   ```

The mock starts with the records in your `*-mock-data.yaml` files, its
[seed data](../../../blueprint-mock-server/docs/mock-server.md#seed-data). For
tests in code, see
[Tests against a running server](../../../blueprint-mock-server/docs/mock-server.md#tests-against-a-running-server).

## Test an API with a Postman collection

`blueprint-generate-postman-collection` writes a
[Postman](https://www.postman.com/) collection: a request for each API
operation, each with tests of what the contracts say comes back.
[Newman](https://github.com/postmanlabs/newman), Postman's command-line
runner, runs it. Requests for one record use the IDs in your seed data, so the
API under test needs the same records.

1. Generate the collection:

   ```bash
   npx blueprint-generate-postman-collection --spec=./release/local --out=./postman
   ```

1. With the mock running, run it against the mock first:

   ```bash
   npx newman run postman/postman-collection.json
   # sends to http://localhost:1080; for another address:
   #   --env-var "baseUrl=http://localhost:8080"
   ```

To test your API in CI on every change, generate the collection from a release
for the CI environment, start the API, and run Newman against it:
[CI/CD for Backend](../../../blueprint-cli/docs/ci-cd-backend.md) has a
complete workflow, the collection's variables, and Newman's options.

## Commands

Every `blueprint-*` command is in the CLI's
[Commands](../../../blueprint-cli/docs/commands.md). Add `--help` to any of
them for its options.
