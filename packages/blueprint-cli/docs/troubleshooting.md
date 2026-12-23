---
description: "Common errors when installing and running the tools, and how to fix them."
---

# Troubleshooting

## Installation Issues

### Node Version Error

```
npm warn EBADENGINE Unsupported engine {
npm warn EBADENGINE   package: '@codeforamerica/blueprint-cli@0.6.0',
npm warn EBADENGINE   required: { node: '>=22.11.0' },
npm warn EBADENGINE   current: { node: 'v20.11.0', npm: '10.2.4' }
npm warn EBADENGINE }
```

npm installs anyway, and only stops with this error if `engine-strict` is set, but the tools need Node 22.11 or later.

**Solution:** Update Node.js to version 22.11.0 or later.

```bash
# Using nvm
nvm install 22
nvm use 22

# Verify
node --version
```

### Native Module Build Failure (better-sqlite3)

```
gyp ERR! build error
```

The mock server depends on `better-sqlite3`, a native module, which npm builds from source when there's no prebuilt copy for your platform and Node version.

**Solution:** Install build tools, then install again.

**macOS:**
```bash
xcode-select --install
```

**Ubuntu/Debian:**
```bash
sudo apt-get install build-essential python3
```

**Windows:** install Python and the Visual Studio Build Tools, with the "Desktop development with C++" workload. See [node-gyp's instructions for Windows](https://github.com/nodejs/node-gyp#on-windows).

## Validation Errors

`blueprint-validate`, and the build and release, report each finding with its rule and where it is. [Validation](validation.md) lists the main checks, with examples of common errors and how to fix them.

A build stops without writing anything when a contract doesn't match its schema, and otherwise writes the build, reports every error, and exits 1.

## Overlay Errors

### Target Not Found

```
Error: An overlay can't be applied:
  - Target $.components.schemas.Ticket.properties.priority does not exist in any file (action: "Describe priority")
```

**Cause:** The overlay action's `target` doesn't match anything in the contracts. The build stops, listing every such action.

**Solution:** Check the contract the overlay means to change, and correct the path. See the [Overlay Guide](../../blueprint-core/docs/guides/overlay-guide.md).

### Overlay Not Found

```
Error: Overlay path does not exist: /home/you/tickets/overlays
```

**Cause:** The `--overlay` path doesn't exist.

**Solution:** Correct the path, or leave out `--overlay` if the set has no overlays.

## Mock Server Issues

The [mock server](../../blueprint-mock-server/docs/mock-server.md) is in `@codeforamerica/blueprint-mock-server`.

### Port Already in Use

```
Error: listen EADDRINUSE: address already in use :::1080
```

**Solution:** Stop the existing process, or use a different port.

```bash
# macOS/Linux
lsof -ti:1080 | xargs kill

# Or use a different port
MOCK_SERVER_PORT=8080 npx blueprint-mock --spec=./release/local
```

A server started with `--detach` stops with `npx blueprint-mock --stop`.

### Database Corruption

```
Error: SQLITE_CORRUPT: database disk image is malformed
```

**Solution:** Start the server with `--store=memory`, which keeps nothing on disk.

### Search Not Working

**Symptom:** Search returns no results when it should.

**Causes:**
- Wrong field name
- Case: an exact match (`field:value`) compares case as written; other text matches ignore it
- No seed records have a value for the field

**Solution:** Check the query against [Search syntax](../../blueprint-core/docs/conventions/resources.md#search-syntax), and the seed records.

### Wrong Data Returned

**Symptom:** The API returns records left over from earlier requests.

**Solution:** Clear the records, then load the seed records again.

```bash
curl -X POST http://localhost:1080/mock/reset
curl -X POST http://localhost:1080/mock/reseed
```

## Client Generation Issues

### Generation Fails: Missing Arguments

```
Error: --spec and --out are required.
```

**Solution:** Provide both.

```bash
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
```

### Type Errors After Generation

**Symptom:** TypeScript errors in code that uses the clients.

**Cause:** The contracts changed, and the clients were generated again with fields renamed or removed.

**Solution:** Fix each use the compiler names. If the clients are out of date instead, build, release and generate them again:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
```

### Zod Validation Error at Runtime

A call throws a `ZodError` whose issue reads:

```
Invalid input: expected string, received number
```

**Cause:** The API's response doesn't match the contract.

**Solution:** Fix the API, or change the contract.

## Postman Issues

### Collection Not Found

```
Could not find collection file
```

**Solution:** Generate the collection first.

```bash
npx blueprint-generate-postman-collection --spec=./release/local --out=./postman-collection.json
```

### Tests Fail with 404

**Cause:** The record IDs in the collection don't exist in the API being tested. The collection takes them from the contracts' seed records.

**Solution:** Load the same seed records into the API being tested. See [What the API needs](ci-cd-backend.md#what-the-api-needs).

### Connection Refused

```
Error: connect ECONNREFUSED 127.0.0.1:1080
```

**Cause:** The API server isn't running, or `baseUrl` points somewhere else.

**Solution:** Start the server, or set `baseUrl`.

## CI/CD Issues

### Mock Server Not Ready

**Symptom:** Tests start before the server is ready.

**Solution:** Start it in the background and wait for its health check.

```yaml
- name: Start mock server
  run: |
    npx blueprint-mock --spec=./release/local --store=memory --detach
    curl --retry 10 --retry-delay 2 --retry-connrefused http://localhost:1080/health
```

### Permission Denied

```
Error: EACCES: permission denied
```

**Solution:** Check file permissions, and don't run npm with `sudo`.

## Getting Help

1. Search existing [GitHub Issues](https://github.com/codeforamerica/safety-net-blueprint/issues)
2. Open a new issue with:
   - Error message
   - Steps to reproduce
   - Node.js version (`node --version`)
   - Operating system
