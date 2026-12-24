---
description: "Build a contract-driven domain from scratch, step by step."
---

# Getting Started: Building a New Domain

This page takes you from an empty folder to a [domain](../concepts/domains.md)
you can try out. The domain here handles support tickets: a ticket is opened,
then resolved, and can be opened again. You'll:

- start a project;
- describe the domain's API: the requests it answers, the states a ticket
  goes through, and the events it sends;
- check what you wrote;
- try it on the [mock server](../../../blueprint-mock-server/docs/mock-server.md)
  and in the [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md).

If the words are new, read [What is the blueprint?](what-is-the-blueprint.md)
first.

## Before you start

Install [Node](https://nodejs.org/) 22.11 or later. The blueprint's tools run
on Node, but you don't write JavaScript: [contracts](../concepts/contracts.md)
are YAML files, and [checks of your own](../guides/contract-types.md#checks-across-contracts)
can be in any language, such as Python or Ruby.

## 1. Start a project

A project is a folder of contracts, with a `blueprint.yaml` that tells the
tools where they are. Make one and install the tools into it:

```bash
mkdir tickets
cd tickets
npx -p @codeforamerica/blueprint-cli blueprint-scaffold project --name @your-org/tickets
npm install --save-dev @codeforamerica/blueprint-cli @codeforamerica/blueprint-mock-server @codeforamerica/blueprint-explorer
```

`blueprint-scaffold project` writes:

- `blueprint.yaml`, which says your contracts are in `contracts/`;
- `package.json`, for installing the tools, and for publishing the contracts
  as a [package](../guides/contract-packages.md) if other projects will use
  them;
- an empty `contracts/` folder, and a `docs/` folder for writing about the
  domain.

`--name` is the name the project would be published under. Start it with a
scope your organization owns on npm: the `@your-org/` prefix.

## 2. Add a domain

```bash
npx blueprint-scaffold domain tickets --resource Ticket --states open,resolved
```

A resource is a kind of record the domain keeps, here a `Ticket`. With
`--states`, each ticket goes through the states you list, starting in the
first. This writes:

- `contracts/tickets-openapi.yaml`, the domain's API in
  [OpenAPI](https://www.openapis.org/): requests to create, read, update,
  delete and list tickets, and what a ticket looks like. A ticket starts with
  a `name` and a `description`; add the fields your tickets need to
  `TicketWritable`, the fields a client can set. See
  [Creating APIs](../guides/creating-apis.md#add-fields).
- `contracts/tickets-state-machine.yaml`, the ticket's state machine: its
  states, and later the actions that move it between them. A ticket's
  `status` field shows which state it's in. State machines are written in the
  [behavioral contract DSL](../concepts/behavioral-contract-dsl.md), the YAML
  language (a domain-specific language, or DSL) the blueprint uses for what a
  domain does.
- `contracts/scenarios/tickets.arazzo.yaml`, a
  [scenario](../concepts/scenarios.md) that creates a ticket and reads it
  back. Scenarios are examples of the domain at work, and tests too.
- `docs/tickets-architecture.md`, a page about the domain, with sections for
  you to fill in.

To add another resource to the domain, run
`npx blueprint-scaffold resource Comment --domain tickets`. Run
`npx blueprint-scaffold --help` to see everything it does.

## 3. Add actions and an event

An action moves a ticket from one state to another. An event is how the
domain tells others that something happened, so they can react without the
domain knowing who they are. Add two actions and one event to
`contracts/tickets-state-machine.yaml`, under `initialState`:

```yaml
    actions:
      - id: resolve
        description: Mark the ticket resolved.
        transition:
          from: open
          to: resolved
        steps:
          - emit: resolved
      - id: reopen
        description: Open the ticket again.
        transition:
          from: resolved
          to: open
    emits:
      - id: resolved
        description: The ticket was resolved.
```

Each action becomes a request in the API: `resolve` becomes
`POST /tickets/{ticketId}/resolve`, named `resolveTicket`. Its step sends the
`resolved` event, which `emits` declares. Events are named for the domain,
the resource and what happened, so this one is `tickets.ticket.resolved`.
Creating, updating or deleting a ticket sends an event on its own, such as
`tickets.ticket.created`; any other event is one you declare and send.

An action can also say who may take it and what else happens when it runs,
such as recording the time. See the
[behavioral contract DSL](../concepts/behavioral-contract-dsl.md), and
[Events](../concepts/inter-domain-communication.md) for when to send one.

## 4. Build and check

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-validate --spec=./build
```

The build puts your contracts together, in `build/`, with the ones every
system gets from the framework. It adds the action requests to your API,
writes `tickets-events-asyncapi.yaml`, your domain's events in
[AsyncAPI](https://www.asyncapi.com/), and makes the Explorer's documentation
pages, at `build/dist/@codeforamerica/blueprint-explorer/index.html`: the
Explorer is one of the project's packages, so the build runs it. The
requests and the events together are your domain's API: everything
the rest of a system sees of it. The
check, `blueprint-validate`, reports anything that breaks the
[conventions](../conventions/README.md) or doesn't fit together, such as an
action that names a state the machine doesn't have.

## 5. Release for your machine

A release is a build with the addresses for one environment filled in, such
as your own machine, a test server or production. An environment is a folder
with a `.env` file giving those addresses. Make one for your machine, at
`environments/local/.env`:

```bash
TICKETS_URL=http://localhost:1080/tickets
PLATFORM_URL=http://localhost:1080/platform
```

`TICKETS_URL` is your domain's address. `PLATFORM_URL` is the address of the
[platform](../concepts/platform.md), the part of the framework every system
has, such as the log of [events](../concepts/inter-domain-communication.md). Then release:

```bash
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
```

The release is in `release/local/`. See
[Release](../concepts/build-and-release.md#7-release) for more on
environments.

## 6. Try it on the mock server

The mock server answers requests as your contracts say. Start it:

```bash
npx blueprint-mock --spec=./release/local
```

In another terminal, create a ticket:

```bash
curl -X POST http://localhost:1080/tickets/tickets \
  -H "Content-Type: application/json" \
  -d '{"name": "Printer jam"}'
```

The address is the domain's, `http://localhost:1080/tickets` from your
`.env`, followed by the API's path, `/tickets`. It answers `201` with the new
ticket, whose `status` is `open`. Resolve it,
using the `id` from that answer:

```bash
curl -X POST http://localhost:1080/tickets/tickets/TICKET_ID/resolve \
  -H "X-Caller-Id: someone"
```

Creating a ticket doesn't need to say who is asking, but an action does:
[`X-Caller-Id`](../../../blueprint-mock-server/docs/mock-server.md#caller-context)
gives it. It
answers `200` with the ticket, now `resolved`. Resolve it again and it's
rejected with `409`, because only an open ticket can be resolved.

The platform keeps a log of every event sent. List it:

```bash
curl http://localhost:1080/platform/events
```

It has two: `tickets.ticket.created` and `tickets.ticket.resolved`, each with
the ticket's `id` as its `subject`. Another domain would react to them. Stop
the server with Ctrl-C.

## 7. Open it in the Explorer

The build made the Explorer's documentation pages. A portal adds the parts
that [run your contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page),
from your release:

```bash
npx blueprint-portal --build ./build --release ./release/local --out ./portal
```

Open `portal/index.html` in a browser. It documents your API, shows the
ticket's states, and runs your scenario a step at a time. It has its own mock
server running in the page, so you don't need to start one.

## 8. Add to the scenario

The starter scenario creates a ticket and reads it back. Add a step that
resolves it, at the end of `contracts/scenarios/tickets.arazzo.yaml`:

```yaml
      - stepId: resolve
        description: Resolve it
        operationId: $sourceDescriptions.tickets.resolveTicket
        parameters:
          - reference: $components.parameters.caller
          - name: ticketId
            in: path
            value: $steps.create.outputs.id
        successCriteria:
          - condition: $statusCode == 200
          - condition: $response.body#/status == 'resolved'
```

The `caller` parameter sends `X-Caller-Id`, as in step 6.

Build, release and put the Explorer together again, and the scenario has a
third step. See [Scenarios](../concepts/scenarios.md) for how to write them.

## 9. Save the commands, and what to commit

Each change means building, releasing and putting the Explorer together
again, so save the three commands as scripts in `package.json`:

```json
"scripts": {
  "build": "blueprint-build --spec=./blueprint.yaml --out=./build && blueprint-validate --spec=./build",
  "release": "blueprint-release --spec=./build --environment=./environments/local --out=./release",
  "portal": "blueprint-portal --build ./build --release ./release/local --out ./portal"
}
```

Then `npm run build && npm run release && npm run portal` does all three.

`build/`, `release/` and `portal/` are made from your contracts each time, so
leave them out of version control, with a `.gitignore`:

```
node_modules/
build/
release/
portal/
```

Commit `environments/`: an env file holds addresses and other values that
differ by environment, never a secret.

## Next steps

- [Creating APIs](../guides/creating-apis.md): naming, fields and the
  patterns an API follows.
- [Behavioral contract DSL](../concepts/behavioral-contract-dsl.md): who
  may take an action, what it does, and how a domain reacts to events.
- [Events](../concepts/inter-domain-communication.md): what your domain
  sends when something happens, so other domains can react, and when to send
  an event instead of calling another domain. [Events](../conventions/events.md)
  in the conventions says how to name and shape them.
- [Rules contracts](../concepts/rules-contracts.md): describe how a decision
  is made.
- [Contract metadata](../concepts/contract-metadata.md): attach information
  to fields, such as help text or where a requirement comes from.
- [Resource composition](../concepts/resource-composition.md): one response
  that brings records together.
- [Contract Sets](../guides/contract-sets.md): the settings in your
  `blueprint.yaml`.
- [Contract Packages](../guides/contract-packages.md): use other teams'
  domains, or share yours.
- [Overlay Guide](../guides/overlay-guide.md): change contracts from a
  package without editing them.
- [Checks across contracts](../guides/contract-types.md#checks-across-contracts):
  add a check of your own, in any language.
- [API Clients](../../../blueprint-cli/docs/api-clients.md): generate code
  for calling your API.
- [Explorer environments](../../../blueprint-explorer/docs/guides/explorer-portal.md#environments):
  have the Explorer call your running mock server, or a real one, instead of
  the mock in the page.
- [Mock Server](../../../blueprint-mock-server/docs/mock-server.md): seed
  data, watch events, and stand in for outside services.
