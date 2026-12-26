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

## Sections

The site's sections are what the menu down the left of every page lists,
under each [domain](../../../blueprint-core/docs/concepts/domains.md) and
across them all. `sections` names them by the second column.

| Section | In `sections` | What it shows |
|------|------|-------------|
| **Overview** | `overview` | Each domain's overview, the first of its pages: what it is, from the first paragraph of its doc, and a card for each of its other pages; then the domains it exchanges calls and events with, what it needs and adds, and the files it's made from. The home page has a card for each |
| **APIs** | `api-reference` | A page for each resource, as its operations' tags group them: its states, its calls, its fields and its events, each a line that opens to the rest. A call that runs a state machine action says what it does, and fields, states and actions show their annotations. Each registry a domain declares has a page too, listed with its resources: its entries and the fields that take their values from it. An adapter's API has no pages, since it's for whoever connects the outside service, not the API's callers. Each operation shows its code samples, a tab for each language. In a portal, they're filled in from the form beside them, and the call goes to the mock running in the page |
| **Data dictionary** | `data-dictionary` | Each field of the writable schemas: its name, type, policy citations and data classification. Export CSV downloads the fields shown as a spreadsheet. Each domain's fields, with their types, are also in `data-dictionaries/DOMAIN-field-inventory.yaml`, one line per field |
| **Events** | `events` | Every event a domain sends, with its sender, what it carries, and who listens for it |
| **Rules** | `rules` | Each ruleset's graph, and a call that evaluates it through the generated TypeScript client, filled in with an example's inputs and showing the outputs they give. It's worked out in the page, with no request to the service. With Try it on, the inputs can be edited in the call |
| **Scenarios** | `scenarios` | In a portal: the Arazzo scenarios, played a step at a time against the mock server running in the browser ([Scenarios](explorer-portal.md#scenarios)) |
| **Playground** | `playground` | In a portal: the demos the set's packages offer ([Playground](explorer-portal.md#playground)) |
| **Docs** | `docs` | The docs of every package in the set, by section, or only the packages its `packages` names. A domain's own doc is also its Docs page |

A site with more than one domain also lists APIs, Events, Scenarios,
Playground and Data dictionary across all of them, under All
domains in the menu. With one domain, its own pages show the same.

Each entry in `sections` holds that section's settings, `hide` and any of its
own:

```yaml
sections:
  overview:
    package-details: false     # its package's needs, additions and files left out
  scenarios:
    first: scenarios/place-an-order.arazzo.yaml   # the one it opens with; the first when omitted
  docs:
    packages: ['@example/orders']                 # the packages whose docs it shows; all when omitted
  playground:
    hide: true
```

- **`hide: true`** leaves a section out. It isn't built or in the menu, and a
  link to it from another section shows as plain text, or is left out when it
  only points there, such as the playground's "See it step by step: …". Hiding `overview` leaves the
  home page without cards, since they open the overviews. In a portal, hiding
  `scenarios` keeps the mock that Try it and the playground run on.
- **`overview.package-details: false`** leaves out what each domain's overview
  says about its package: what it needs, what it adds to the build and its
  files. Those are for people packaging contracts, so a developer portal for
  the services' callers can leave them out.
- **`scenarios.first`** is the scenario the Scenarios page opens with, by its
  path in the contract set. Without it, it's the first.
- **`docs.packages`** lists the packages whose docs the Docs section shows, by
  their npm names, such as a developer portal showing only its services' docs
  and not the framework's. Without it, every package's docs are shown. A name
  that isn't a package with docs stops the build.

A section name that isn't in the table fails validation.

## Domains

Every domain the set has is in the site, with all of its resources, unless
`domains` hides it. Settings go under each domain's name, the same way as
`sections`. This example hides a whole domain:

```yaml
domains:
  decision-support:
    hide: true
```

A hidden domain has no pages in the site, no item in the menu and no card on
the home page, and links to its pages show as plain text. Its package's docs
are the Docs section's to show, chosen by `sections.docs.packages`.

`resources` hides one resource of a domain and keeps the rest. A resource is
what an operation's first tag names, and it has its own page in the API
reference. A developer portal for transcription might leave out Platform's
Metrics, since transcription declares no metrics. It would keep Events and
Registries, which its callers use:

```yaml
domains:
  platform:
    resources:
      metrics:
        hide: true
```

A resource is named as its page is: its tag in lower case with dashes, so
"Transcription sessions" is `transcription-sessions`. A hidden resource has
no page or row in the API reference, and links to its calls show as plain
text.

A domain or resource name the set doesn't have stops the build.

## A site's own content

A site, such as a developer portal, says what it is and who publishes it in
its settings. Files they name are relative to the set's `blueprint.yaml`, and
the build copies them into the site:

```yaml
name: Orders
logo: logo.svg                    # in the header, in place of the Blueprint mark
colors:                           # Code for America's when omitted
  primary: '#1d4f91'
  secondary: '#00718f'
organization:                     # in the footer; Code for America when omitted
  name: Example Co.
  url: https://example.com
pages: pages                      # a folder of the site's own pages
annotations: [reason, policy]     # the annotation fields to show; all when omitted
script: portal.js
home:
  title: Orders Developer Portal  # "NAME Explorer" when omitted
  tagline: APIs for placing and tracking orders. **Try them in your browser.**
  featured:                       # under the tagline
    heading: Start here
    links:
      - label: Getting started
        href: pages/getting-started.html
      - label: Live demo
        href: https://example.com/demo
```

- **`name`** is the project's name: in the bar across the top of every page,
  the footer, and the default title.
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
- **`script`**: see [A site's own script](#a-sites-own-script).
- **`home`** is the home page: see [The home page](#the-home-page).

### Pages

`pages` is a folder. Each Markdown page in it becomes an HTML page of the same
name in the Explorer's layout, titled by its first heading: links, code
blocks and tables included. Anything else, an HTML page or an image, is used
as it is.

The menu lists the folder's pages first, by their titles, in the order of
their file names. Each folder inside it is a group of its own at the end of
the menu, named for the folder, such as `pages/help/` for a Help group. Link a
page from `home.featured` too, to put it under the tagline on the home page.

`menu.pages` leaves a page out of the menu but keeps it in the site, for a page
something links to but nobody reads, such as a stand-in sign-in page an
environment sends callers to. Name the page as the folder has it, without
`.md` or `.html`, and with its subfolder for one in a group:

```yaml
pages: pages
menu:
  pages:
    fake-sign-in:
      hide: true
```

A name with no page in the folder, or with both a `.md` and an `.html` page,
stops the build.

### The home page

- **`home.title`** is the home page's title. Without it, it's "*name*
  Explorer".
- **`home.tagline`** is a sentence or two of Markdown under the title. Without
  one, it's "Reference and tools for the *name* contracts."
- **`home.featured.links`** are links under the tagline, each with a `label`
  and an `href`: the site's own pages, such as `pages/getting-started.html`,
  or anything else, such as a live demo. `home.featured.heading` puts a label
  before them. There's none by default.

## Annotations

[Annotations](../../../blueprint-core/docs/concepts/contract-metadata.md) are
notes attached to the contracts, such as the policy a field is collected for.
`annotations` lists the annotation fields the site shows, in the data
dictionary and on the API reference's pages. Without it, every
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
