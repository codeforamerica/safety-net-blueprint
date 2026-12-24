---
description: "Add the Explorer to a contract set and choose its site's settings: its name, look, pages, sections and annotations."
---

# Explorer Settings

The [Explorer](../concepts/explorer.md) is the website the tools make from a
[contract set](../../../blueprint-core/docs/guides/contract-sets.md)'s
contracts. This guide adds it to a set and goes through every setting of the
site. For putting the site together with the environments it runs the
contracts in, see [Explorer Portal](explorer-portal.md).

## Adding the Explorer to a set

The Explorer is a
[contract package](../../../blueprint-core/docs/guides/contract-packages.md)
itself. List it in the set's `devDependencies`, so it's the set's own tool and
nobody who uses the set gets it:

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

Give its settings under `packages` in the set's `blueprint.yaml`:

```yaml
# blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    name: Orders
```

Then every build has the site, in `dist/@codeforamerica/blueprint-explorer/`,
made by the Explorer's generator once the build passes validation:

```bash
npx blueprint-build --spec=blueprint.yaml --out=build
```

Publish it on GitHub Pages or any static host.

Validation checks the settings against the `settingsSchema` in the Explorer's
[`blueprint.yaml`](../../blueprint.yaml), which says what each one may be. All
are optional.

## What the build adds

The build's site is documentation only, the same for every
[environment](../../../blueprint-core/docs/getting-started/glossary.md#environment)
(each place the system runs). What runs the contracts — the mock, Try it,
Scenarios and the playground — is added by `blueprint-portal`, which puts the
site together with a release for each environment (see
[Explorer Portal](explorer-portal.md)).

Two more of the Explorer's generators give every operation code samples, in
its `x-codeSamples`: a curl command, and a call through the
[generated TypeScript client](../../../blueprint-cli/docs/api-clients.md). Each
value a caller fills in is written as an OpenAPI runtime expression, such as
`{{$request.path.orderId}}`. The samples are in the built contracts, so other
tools that show `x-codeSamples` show them too. To add a language, see
[Adding code samples in a language](../../../blueprint-core/docs/guides/contract-packages.md#adding-code-samples-in-a-language).

## Sections and `hide`

The site's sections are the tabs across the top of every page, and the tabs
of each [domain](../../../blueprint-core/docs/concepts/domains.md)'s pages. The
`hide` setting names them by the second column.

| Section | `hide` | What it shows |
|------|------|-------------|
| **Domains** | `context-map` | The home page: every domain and the calls and events between them, built from the contracts. Each domain has an overview, the first of its tabs, with what it is, its APIs, the scenarios that show them working, the domains it exchanges calls and events with, and the files it's made from |
| **APIs** | `api-reference` | Endpoint docs from the built OpenAPI specs: parameters, request and response schemas, status codes, and links to related state machine transitions. Each operation shows its code samples, a tab for each language. With Try it on, they're filled in from its form, and the call goes to the mock running in the page |
| **Data dictionary** | `data-dictionaries` | Each field of the writable schemas: its name, type, policy citations and data classification. Export CSV downloads the fields shown as a spreadsheet. Each domain's fields, with their types, are also in `data-dictionaries/DOMAIN-field-inventory.yaml`, one line per field |
| **Events** | `event-catalog` | Every event a domain sends, with its sender, what it carries, and who listens for it |
| **State machines** | `state-machine-docs` | Each resource's states, transitions, guard conditions, actor restrictions and event subscriptions |
| **Rules** | `rules-docs` | Each ruleset's graph, and a call that evaluates it through the generated TypeScript client, filled in with an example's inputs and showing the outputs they give. It's worked out in the page, with no request to the service. With Try it on, the inputs can be edited in the call |
| **Annotations** and **Registries** | `annotations-explorer` | Each domain's [annotations](../../../blueprint-core/docs/concepts/contract-metadata.md), the notes attached to its contracts, and each [registry](../../../blueprint-core/docs/getting-started/glossary.md#registry)'s entries, with where they're cited |
| **Scenarios** | `scenarios` | In a portal: the Arazzo scenarios, played a step at a time against the mock server running in the browser ([Scenarios](explorer-portal.md#scenarios)). Set `first_tour` to choose the scenario it opens with |
| **Playground** | `playground` | In a portal: the demos the set's packages offer ([Playground](explorer-portal.md#playground)) |
| **Docs** | `docs` | The docs of every package in the set, by section. A domain's own doc also opens from its Docs tab |

A site with one domain opens on that domain, and has no Domains, APIs, Data
dictionary or Events tab across the top: its domain's own tabs show the same.

`hide` lists sections the site leaves out, such as `hide: [context-map]` for a
developer portal. A hidden section isn't built, the home page has no card for
it, and a link to it from another section shows as plain text, or is left out
when it only points there, such as a "State machine →" badge. A name that
isn't a section fails validation. In a portal, hiding `scenarios` keeps the
mock that Try it and the playground run on.

## A site's own content

A site, such as a developer portal, says what it is and who publishes it in
its settings. Files they name are relative to the set's `blueprint.yaml`, and
the build copies them into the site:

```yaml
name: Orders
title: Orders Developer Portal    # on the home page; "NAME Explorer" when omitted
tagline: APIs for placing and tracking orders. **Try them in your browser.**
logo: logo.svg                    # in the header, in place of the Blueprint mark
colors:                           # Code for America's when omitted
  primary: '#1d4f91'
  secondary: '#00718f'
organization:                     # in the footer; Code for America when omitted
  name: Example Co.
  url: https://example.com
pages: pages                      # a folder of the site's own pages
featured_heading: Start here
featured_links:                   # under the tagline
  - label: Getting started
    href: pages/getting-started.html
  - label: Live demo
    href: https://example.com/demo
annotations: [reason, policy]     # the annotation fields to show; all when omitted
first_tour: scenarios/place-an-order.arazzo.yaml
script: portal.js
```

- **`name`** is the project's name: in the bar across the top of every page,
  the footer, and the default title.
- **`title`** is the home page's title. Without it, it's "*name* Explorer".
- **`tagline`** is a sentence or two of Markdown under the site's title.
  Without one, it's "Reference and tools for the *name* contracts."
- **`logo`** is an image, SVG, PNG, JPEG or WebP, shown beside the name in the
  home page's header in place of the Blueprint mark.
- **`colors`** are named as the
  [U.S. Web Design System](https://designsystem.digital.gov/design-tokens/color/theme-tokens/)
  names a theme's colors: `primary` for the header and headings, `secondary`
  for links and buttons, `accent-cool` and `accent-warm` beside them, `base`
  for text and the page, and `info`, `success`, `warning`, `error` and
  `emergency` for what each says, such as an environment's
  [`notice`](explorer-portal.md#portalyaml). Each is a hex color. Some have
  lighter versions, such as `secondary-light`; one not given is worked out
  from its color. The settings schema lists every name.
- **`organization`** is who publishes the site, named in the footer, with a
  link when it has a `url`. Without it, it's Code for America.
- **`annotations`**: see [Annotations](#annotations).
- **`first_tour`** is the scenario the Scenarios page opens with, by its path
  in the contract set. Without it, it's the first.
- **`script`**: see [A site's own script](#a-sites-own-script).

### Pages

`pages` is a folder. Each Markdown page in it becomes an HTML page of the same
name in the Explorer's layout, titled by its first heading: links, code
blocks and tables included. Anything else, an HTML page or an image, is used
as it is. Link a page from `featured_links`.

### Featured links

`featured_links` are links under the tagline on the home page, each with a
`label` and an `href`: the site's own pages, such as
`pages/getting-started.html`, or anything else, such as a live demo.
`featured_heading` puts a label before them. There's none by default.

## Annotations

[Annotations](../../../blueprint-core/docs/concepts/contract-metadata.md) are
notes attached to the contracts, such as the policy a field is collected for.
`annotations` lists the annotation fields the site shows, in the data
dictionary and on the Annotations and Registries pages. Without it, every
field is shown. Use it to leave out internal fields your readers don't need.

## A site's own script

Name a JavaScript file in the settings, relative to the set's
`blueprint.yaml`, and every page loads it before the mock starts:

```yaml
script: portal.js
```

The script can send some APIs to real services by setting
`BlueprintExplorer.routing`, in the mock server's
[routing](../../../blueprint-core/docs/concepts/routing.md) format: a URL with
`to`, or a `handler` function, such as one that adds the visitor's sign-in
token. Every mock the Explorer starts takes it, and with none, every call
stays in the page.

```js
// portal.js
BlueprintExplorer.routing = [{
  operation: ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'],
  handler: async (request) => { /* add the token, then forward the call */ },
}];
```

On the API reference, an operation whose call leaves the page has a "Real
service" tag beside Send.

The mock server guide's
[routing section](../../../blueprint-mock-server/docs/mock-server.md#answering-in-a-page)
shows a handler that forwards a call. A real service has to accept requests
from the site's address (CORS).

For an adapter to start from, which transcribes in the page, see
[Where each part runs](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md#where-each-part-runs-routing)
in the transcription package, `@codeforamerica/contracts-transcription`.
An environment can route calls too, without a script: see
[Routing](explorer-portal.md#routing).
