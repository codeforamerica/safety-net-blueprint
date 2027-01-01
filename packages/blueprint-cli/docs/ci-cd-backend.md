---
description: "Check a contract set in CI, and test an API built to it against its contracts."
---

# CI/CD for Backend

Two jobs to run in CI for a [contract set](../../blueprint-core/docs/guides/contract-sets.md):

- **Check the contracts** on every change, so a broken contract never merges.
- **Test an API against the contracts**: a backend built to them, run against a [Postman](https://www.postman.com/) collection generated from them, with [Newman](https://github.com/postmanlabs/newman), Postman's command-line runner.

The examples assume a project like the one in [Getting Started: Building a New Domain](../../blueprint-core/docs/getting-started/new-domain-builders.md): a `blueprint.yaml`, an `environments/` folder, and `@codeforamerica/blueprint-cli` in its `devDependencies`.

## Checking the contracts

The build validates the set and exits 1 when there's an error, and the release validates each environment's release and writes nothing when there's one. Building and releasing every environment checks everything:

```yaml
# .github/workflows/contracts.yml
name: Contracts

on: [push, pull_request]

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm ci
      - run: npx blueprint-build --spec=./blueprint.yaml --out=./build
      - run: npx blueprint-release --spec=./build --environment=./environments/staging --environment=./environments/production --out=./release
```

On GitLab CI:

```yaml
# .gitlab-ci.yml
validate:
  image: node:22
  script:
    - npm ci
    - npx blueprint-build --spec=./blueprint.yaml --out=./build
    - npx blueprint-release --spec=./build --environment=./environments/staging --environment=./environments/production --out=./release
```

To check a build or release made somewhere else, run `npx blueprint-validate --spec=DIR`. See [Validation](validation.md).

## Testing an API against the contracts

`blueprint-generate-postman-collection` writes a collection with requests for each API's operations, each with tests of what the contracts say comes back: the status code, a JSON body, and a list's `items`, `total`, `limit` and `offset`. Newman runs it against the API.

Generate it from a release for the environment the tests run in, here `environments/ci`, whose `.env` gives each API's address:

```yaml
# .github/workflows/contract-tests.yml
name: Contract Tests

on: [push, pull_request]

jobs:
  contract-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm ci

      - name: Start the API
        run: |
          docker compose up -d   # or however your API starts
          curl --retry 10 --retry-delay 2 --retry-connrefused http://localhost:8080/health

      - name: Generate the collection
        run: |
          npx blueprint-build --spec=./blueprint.yaml --out=./build
          npx blueprint-release --spec=./build --environment=./environments/ci --out=./release
          npx blueprint-generate-postman-collection --spec=./release/ci --out=.

      - name: Run the contract tests
        run: |
          npx newman run postman-collection.json \
            --env-var "baseUrl=http://localhost:8080" \
            --reporters cli,junit \
            --reporter-junit-export results.xml

      - name: Upload test results
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: contract-test-results
          path: results.xml
```

If the API's repository doesn't hold the contracts, generate the collection where the contracts are, commit it to the API's repository, and generate it again when the contracts change. The job then needs only Newman:

```yaml
- name: Run the contract tests
  run: npx newman run tests/contract/postman-collection.json --env-var "baseUrl=http://localhost:8080"
```

### What the API needs

- **The seed records.** The collection's requests that get, update or delete a record, or take an action on one, use the first [seed record](../../blueprint-mock-server/docs/mock-server.md#seed-data)'s ID from the contracts' `*-mock-data.yaml` files. Without seed records for a resource, the collection has only its list requests and a request for a record that doesn't exist. The API under test needs the same records.
- **The paths.** Each request is `baseUrl` followed by its API's path, which starts with the path in the release's address for it: for `http://localhost:1080/tickets`, the API's `/tickets` is requested at `/tickets/tickets`. Set `baseUrl` to the API's host.
- **Who's asking.** Requests that take an action send `X-Caller-Id`, from the `DOMAIN.callerId` variable.

## Collection variables

| Variable | Default | Description |
|----------|---------|-------------|
| `baseUrl` | `http://localhost:1080`, or `POSTMAN_BASE_URL` when the collection was generated | Where the requests go |
| `DOMAIN.callerId`, such as `tickets.callerId` | `postman-test-user` | The `X-Caller-Id` an action's request sends |
| `DOMAIN.PARAMETER`, such as `platform.type` | empty | A path parameter no seed record fills |

Override any of them with `--env-var`:

```bash
npx newman run postman-collection.json \
  --env-var "baseUrl=http://localhost:8080" \
  --env-var "tickets.callerId=ci-tester"
```

## Newman options

### Authentication

The collection sends no credentials. If the API needs a token, add a collection-level pre-request script to the generated file, after generating it, and pass the token with `--env-var "authToken=$API_TOKEN"`:

```javascript
pm.request.headers.add({
  key: 'Authorization',
  value: 'Bearer ' + pm.environment.get('authToken')
});
```

### Reporters

```bash
# JUnit, for CI
npx newman run postman-collection.json \
  --reporters cli,junit \
  --reporter-junit-export results.xml

# HTML, after npm install --save-dev newman-reporter-html
npx newman run postman-collection.json \
  --reporters cli,html \
  --reporter-html-export report.html
```

### Running some of the tests

The collection has a folder for each domain, with a folder for each resource in it. `--folder` runs one, by name, and can be repeated:

```bash
npx newman run postman-collection.json --folder tickets
```

### Stopping early and timeouts

```bash
# Stop at the first failure
npx newman run postman-collection.json --bail

# Request and script timeouts, in milliseconds
npx newman run postman-collection.json --timeout-request 10000 --timeout-script 5000
```

## Debugging failures

`--verbose` shows each request and response in full:

```bash
npx newman run postman-collection.json --verbose
```

**Connection refused:**
- The API isn't running or isn't ready yet
- Wrong port in `baseUrl`

**404 errors:**
- The API's paths don't match the contracts (check casing and plurals)
- The seed records' IDs aren't in the API's database

**Wrong response shape:**
- A required field is missing, or a field has the wrong type

**Authentication errors:**
- Token not set or expired
- Wrong `Authorization` header format

## Running from a test suite

Newman also runs from code, such as a `node:test` suite:

```javascript
// tests/contract.test.js
import newman from 'newman';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the API matches its contracts', async () => {
  const summary = await new Promise((resolve, reject) => {
    newman.run({
      collection: './postman-collection.json',
      envVar: [{ key: 'baseUrl', value: process.env.API_URL ?? 'http://localhost:8080' }],
      reporters: ['cli'],
    }, (error, summary) => (error ? reject(error) : resolve(summary)));
  });
  assert.equal(summary.run.failures.length, 0, `${summary.run.failures.length} contract tests failed`);
});
```
