---
description: "Release a build for an environment: its addresses, how its callers sign in, and where its calls go."
---

# Releasing to an Environment

A build is the same for every environment. A release is that build made ready
for one environment, such as your machine, a test site or production, with
its addresses, sign-in and routing. Whatever runs the contracts, the mock
server included, runs a release
([why](../concepts/build-and-release.md#7-release)).

The examples use the `tickets` set from
[Creating APIs](creating-apis.md#check-it), built into `./build`.

## 1. Make the environment's folder

```
environments/
  local/      # the folder's name is the environment's
    .env
```

## 2. Give every domain's address

```bash
# environments/local/.env
TICKETS_URL=http://localhost:1080/tickets      # DOMAIN_URL for every domain in the build
PLATFORM_URL=http://localhost:1080/platform    # the framework's platform too
# TICKETS_ADAPTER_URL=...                      # an adapter's, for an outside service
# MAX_OPEN_TICKETS=50                          # any ${NAME} in a contract or overlay
```

An address can have a path or not (`https://tickets.example.org`), or be
relative (`/tickets`) when the API is served beside what calls it. Never put
a secret here: everything released is published.

## 3. Release it

```bash
npx blueprint-release --spec=./build --out=./release --environment=environments/local
npx blueprint-mock --spec=release/local     # run the mock server on it
```

The release goes in `release/local/`, with every address filled in and every
domain API requiring the environment's sign-in. It stops, writing nothing,
when a `${NAME}` has no value. Give `--environment` once for each
environment to release several.

## 4. Change how callers sign in

By default callers name themselves in an `X-Caller-Id` header, and nothing is
checked. For real sign-in, add an overlay to the environment's folder. It may
change only the framework's security schemes:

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
        openIdConnectUrl: ${SIGN_IN_URL}   # given in the environment's .env
        x-caller:                          # the token claims with the caller's id and roles
          id: sub
          roles: roles
  - target: $.callerId
    description: Callers sign in instead of naming themselves
    remove: true
```

See [x-caller](../conventions/extensions.md#x-caller) and
[Security](../conventions/security.md#per-environment).

## 5. Say where calls go

By default the mock server answers every call. When something else answers
some, such as your own service or an [adapter](../concepts/adapters.md), add
a routing file ([Routing](../patterns/routing.md)):

```yaml
# environments/staging/routing.yaml
routing:
  - domain: tickets
    to: https://tickets.staging.example.org   # or handler: a module that answers in the page
```

The release checks it against the contracts and puts it in the release's
`config/`, with any `handler:` bundled. Any other file in the folder, such as
the Explorer's `portal.yaml`, is copied there too.

## Giving the files one by one

When an environment's files aren't in one folder:

```bash
npx blueprint-release --spec=./build --out=./release \
  --env-variables=production.env --env-overlay=sign-in.yaml --routing=routing.yaml --config=portal.yaml
# named for its env file: production.env and .env.production are production; a plain .env, its folder
```

Run `npx blueprint-release --help` for every flag.
