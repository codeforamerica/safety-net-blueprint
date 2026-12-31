---
description: "How to write a domain's doc, its decision records and its diagrams."
---

# Docs

These rules are for a domain's docs: its own doc, such as `docs/tickets.md`, the docs beside it, and its decision records and diagrams. Where a doc goes, its front matter and how it links are in [Package docs](contract-files.md#package-docs). The transcription package's docs follow them, as a model.

A domain's docs are for two kinds of reader: developers building an app that calls its APIs, and the people who run it, connect it to other services, or change its contracts. Sort them by reader, as Diátaxis does for docs with very different readers, using the names GitLab's docs use:

```text
docs/
  tickets.md        the domain's own doc: what it does, for every reader
  use/              for developers calling its APIs
  administer/       for the people who deploy and configure it
  extend/           for the people who connect it to another service
  decisions/        its decision records
```

Write a folder only when it has something in it. A site can leave out any of them; a developer portal for the APIs' callers shows the domain's doc and `use`. The Explorer shows `administer`, `extend` and `decisions` under the domain's Docs, which a site that leaves out all three doesn't have.

Don't repeat what the generated pages show: fields, states, events and contract files are in the API reference, the data dictionary and the package's README. Link to them instead.

## Domain doc

Write these sections, in this order. `blueprint-scaffold domain` writes them as headings to fill in. The Explorer shows them on the domain's overview page, around a "Get started" line and a card for each of its other pages, as a product's docs open.

### Overview

One or two paragraphs: what the domain does, for whom, and what you can build with it.

### Limits

What a caller might expect it to do that it doesn't, each in a sentence, and what to do instead: something not built yet, something left to your own code, a limit on size or time.

## use/

Put what a caller needs to know in the contracts and the guides first: what one call or event means goes in its description, and how calls and events work together goes in a step of the scenario that shows it, which runs. Write a doc here only for what neither can show, one per task, named for it. The Explorer lists them with the domain's guides, after the step-by-step ones, which are scenarios in `contracts/scenarios/`.

## administer/

- **`architecture.md`:** the parts, where each runs, and how they connect, drawn as [flows](#flows), then where each part runs. References go at its end.
- **`configuring.md`:** what a contract set can change with an [overlay](../guides/overlay-guide.md), one item per area, then a table of [what not to change](#what-not-to-change).
- **Capability coverage** (optional), in a doc of its own: capabilities systems of this kind usually have, and whether the domain covers each ([Capability coverage table](#capability-coverage-table)).

## extend/

One doc per way to connect the domain to another service, such as `adapter.md`: what the adapter must do, the operations and events it uses, and an example to start from.

## Decision records

Write each design decision as a record of its own, an architecture decision record in the [MADR](https://adr.github.io/madr/) format, in the package's `docs/decisions/` folder, named and numbered as [Package docs](contract-files.md#package-docs) says, in four digits: `tickets-0003-short-title.md` for `tickets.md`. The Explorer lists the records under the domain's Docs.

Start it with front matter:

- `description`: one line saying what was decided.
- `status`: `accepted`, `proposed`, or `superseded by tickets-0012` when a later record replaces it. Keep a superseded record and its number.

Then these sections, in this order. Leave out an optional one that has nothing in it.

- **Context and Problem Statement:** One sentence naming the problem or constraint forcing the decision, then what is being chosen; not "whether to use X or Y". Then any background a reader needs before the options make sense.
- **Decision Drivers:** Two to four bullets. Comparisons with other products, and requirements from regulations, go here and nowhere else.
- **Considered Options:** Lettered A, B, C. Two or three realistic alternatives, each with what it gives and what it costs. Mark the chosen one with a checkmark.
- **Decision Outcome:** "Chosen option: B." then why, when the checkmark doesn't say it all.
  - **Consequences** (optional, a subsection): a limitation of the chosen option that implementers should know about, and how to address it.
- **More Information** (optional): a pointer to `administer/configuring.md` when a rejected option is one a set might still choose; what's left for later; and the doc the decision belongs to.

## What not to change

List the elements an overlay must not remove or change. Cast a wide net: include anything whose removal would break a legal or regulatory requirement, records retention, audit, or coordination between domains.

The table has two columns: what, and why. In the why, cite the specific requirement, by its name and section, or name the structural dependency, such as the other domain that reads the field. Never write only "important for compliance".

## Capability coverage table

The table has three columns: capability, industry standard and blueprint status. For the industry standard, say how the products a team would otherwise buy for this work handle it, naming them.

The blueprint status is one of:

- **Planned:** On the roadmap, with a tracking issue.
- **Partial:** Some coverage exists.
- **Not in scope:** A deliberate decision that this is not the domain's concern. Give the reason: the domain that owns it, or the design reason.
- **Adapter layer:** Left to the [adapter](../concepts/adapters.md), the code that connects the contracts to an outside system.
- **Gap:** Major products have it, the domain doesn't, and no decision has been made yet.

## Writing rules

- **Put the reasons for a design in decision records.** Reasons and comparisons with other products belong only there; don't restate them in other docs.
- **Keep process steps free of implementation details:** no event names, field names or domain names. Write "a task is created for an agent", not "the workflow domain creates a task when tickets.ticket.created arrives".
- **Say why.** Every field, state and process step says why it exists: a requirement (cite it), the problem it solves, or the industry practice it follows (name who else does it this way). "Supports document management" is not a reason.
- **Write plainly,** for the people who decide what the domain does, not only for developers. Avoid jargon such as "signed URL", "polymorphic discriminator" or "async quarantine"; if a reader who doesn't write code wouldn't follow a sentence, rewrite it.
- **Put a decision that applies across domains in a doc of its own,** not in one domain's doc. If a domain's decision says "this applies to every domain", move it out and leave a one-line link.
- **Link, never duplicate.** The test: if someone changes a decision, can they find every place that mentions it by following links?
- **Leave out the mock server.** It's a tool for development, not part of the domain's design: no sections, decisions or capability rows about it.

## Diagrams

### Flows

Draw a flow between parts of a system, such as a page, the blueprint, an adapter and a vendor, so a reader can follow it. Use one to show how several parts work together over time. Don't draw one for a single state machine's states and transitions, which the generated state machine docs show, or for one request and its answer, which a sentence or the operation's own docs say better.

- Start with an overview: a flowchart of the parts and what passes between them, in plain words, with what's optional labeled optional. Then one short sequence diagram per moment, such as starting, each step of the main use, a pause, a dropped connection and stopping, each with only the parts it needs and five to fifteen arrows. One large diagram that answers every question at once is hard to read.
- Show where each part runs. Group what runs in the browser in a box, and draw a system that runs in two places, such as the blueprint in the page and on the server, as two participants.
- Label each arrow with what the contracts name it: a request with its action or operationId, an event with its name. Describe in words only what isn't in the contracts, such as a vendor's protocol or audio.
- Say which way things go. Use one-way arrows, and name what moves, such as audio out and text back, rather than one two-way arrow.
- Give the arrow styles a short key: a request, its answer, an event, a message on an open connection, a connection closing.
- Write diagrams in [Mermaid](https://mermaid.js.org/) in the Markdown, which GitHub draws, and keep a semicolon out of a sequence diagram's message, which Mermaid reads as the end of a line.

For an example, see transcription's [architecture](../../../transcription/docs/administer/architecture.md).

### Colors

In the blueprint's own packages, color diagrams with the Explorer's palette, by what each color means. Don't use colors outside it.

| Color | Dark | Mid | Light |
| --- | --- | --- | --- |
| `dark_blue` | #2B1A78 | #5650BE | #C2C0E8 |
| `rich_red` | #AF121D | #EF6C75 | #F9C8CB |
| `light_blue` | #A1B4EA | #C9D4F3 | #E6EBF9 |
| `warm_yellow` | #FFB446 | #FFD699 | #FFF3E0 |
| `deep_green` | #006152 | #00AD93 | #E2F9F6 |
| `sand` | #E9CCBE | #F7EDE8 | #F5F0ED |
| `black` | #000000 | #F3F3F3 | #FFFFFF |

- `dark_blue`: the system and the blueprint, the event bus, core infrastructure.
- `rich_red`: problems, broken coupling, errors.
- `warm_yellow`: older systems, warnings, states to watch.
- `deep_green`: success, healthy or moved states, consumers that don't depend on the sender.
- `light_blue`: backgrounds of phases and columns, secondary parts.
- `sand`: neutral structure, borders, dividers.
- `black`: text (#000000), backgrounds (#F3F3F3), white space (#FFFFFF).

## Rationale

A domain's docs are read by developers calling its APIs and by the people who
run and change it, who need different things. Sorting them by reader follows
Diátaxis's advice for docs with very different readers
(https://diataxis.fr/complex-hierarchies/), with GitLab's names for the
readers (https://docs.gitlab.com/): Use, Administer, Extend. A site then
shows each reader what's theirs by leaving out folders. The generated pages
already show fields, states, events and files, so the docs link to them
rather than repeat them. Reasons are kept in decision records, so a changed
decision is found in one place. MADR is a common template for architecture
decision records. Mermaid is text in the Markdown, so a diagram is reviewed
and changed like the doc around it.
