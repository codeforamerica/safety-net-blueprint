---
description: "Release a build for an environment: its addresses, how its callers sign in, and where its calls go."
---

# Releasing to an Environment

A build is the same for every environment: it has no addresses and no sign-in. A release is that build made ready for one environment, such as your own machine, a test site or production, with the values that differ between them. Whatever runs the contracts, the mock server among them, runs a release. This guide makes one. For why it works this way, see [Release](../concepts/build-and-release.md#7-release) in Build and Release.

The examples use a `tickets` set built into `./build`, as [Creating APIs](creating-apis.md#check-it) builds it, and run from the folder with its `blueprint.yaml`.

## 1. Make the environment's folder

Give each environment a folder of its own, named for it, in an `environments/` folder beside your `blueprint.yaml`. The release takes the environment's name from the folder.

```
environments/
  local/
    .env
```

## 2. Give every domain's address

In the folder's `.env`, give the address of every domain in the build, one `NAME=value` line each. The build names each domain's variable for it, in capitals with `_URL` after it: `TICKETS_URL` for `tickets`. List the framework's `platform` domain too, which holds the event log.

```bash
# environments/local/.env
TICKETS_URL=http://localhost:1080/tickets
PLATFORM_URL=http://localhost:1080/platform
```

An address can be anywhere, with a path or without (`https://tickets.example.org`), or relative (`/tickets`) when the API is served beside whatever calls it, as the Explorer's page does. An [adapter](../concepts/adapters.md)'s address, for the API of an outside service, is named for its domain, `TICKETS_ADAPTER_URL`.

Write any other value that differs by environment as a `${NAME}` in a contract or an overlay, such as a threshold, and give its value here too. The release fills in every `${NAME}` it finds, in every document.

Never put a secret in an `.env` file, a contract or an overlay: everything released is published, and the Explorer shows it.

## 3. Release it

```bash
npx blueprint-release --spec=./build --out=./release --environment=environments/local
```

The release goes in `release/local/`: the build's contracts, with the addresses filled in, every domain API requiring the environment's sign-in, and, when the environment has routing or other files, a `config/` folder for them. It needs nothing outside its folder. The release stops, and writes nothing, when a `${NAME}` has no value, naming it.

Run the mock server on it:

```bash
npx blueprint-mock --spec=release/local
```

Give `--environment` once for each environment to release several at once.

## 4. Change how callers sign in

Without an overlay of its own, an environment signs callers in as the build does: the framework's `callerId` scheme, which takes the caller's id from an `X-Caller-Id` header and checks nothing. For an environment where callers sign in for real, add an overlay to its folder that changes the framework's `components/security-schemes.yaml`. The release refuses an environment overlay that changes anything else.

```yaml
# environments/production/sign-in.yaml
overlay: 1.0.0
info:
  title: Production sign-in
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: $
    description: Callers sign in with the organization's identity provider
    update:
      signIn:
        type: openIdConnect
        openIdConnectUrl: ${SIGN_IN_URL}
        x-caller:
          id: sub
          roles: roles
  - target: $.callerId
    description: Callers sign in instead of naming themselves
    remove: true
```

Give `SIGN_IN_URL` in the environment's `.env`. `x-caller` names the token claims that hold the caller's id and roles ([x-caller](../conventions/extensions.md#x-caller)). See [Security](../conventions/security.md#per-environment) for the rules.

## 5. Say where calls go

By default the mock server answers every call itself. When something else answers some of them, such as a service you've built for one domain or an adapter for an outside service, add a `routing.yaml` to the environment's folder ([Routing](../patterns/routing.md)):

```yaml
# environments/staging/routing.yaml
routing:
  - domain: tickets
    to: https://tickets.staging.example.org
```

The release checks the routing against the contracts, and puts it in the release's `config/`, where the mock server reads it. A routing entry's `handler:`, a module that answers in the page, is bundled into `config/adapters/` with what it imports.

Any other file in the folder, such as the Explorer's `portal.yaml`, is copied into `config/` as it is, for the tool that reads it.

## Giving the files one by one

When an environment's files aren't in one folder, name each one:

```bash
npx blueprint-release --spec=./build --out=./release \
  --env-variables=production.env --env-overlay=sign-in.yaml --routing=routing.yaml --config=portal.yaml
```

The environment is then named after its env file: `production.env` and `.env.production` are both production, and a plain `.env` takes its folder's name. Run `npx blueprint-release --help` for every flag.
