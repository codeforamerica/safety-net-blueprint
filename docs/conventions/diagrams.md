# Diagrams

Use this palette for all diagrams. Apply the colors semantically; do not
introduce colors outside it.

## Diagrams

### Palette

| Color | dark | mid | light |
| --- | --- | --- | --- |
| `dark_blue` | #2B1A78 | #5650BE | #C2C0E8 |
| `rich_red` | #AF121D | #EF6C75 | #F9C8CB |
| `light_blue` | #A1B4EA | #C9D4F3 | #E6EBF9 |
| `warm_yellow` | #FFB446 | #FFD699 | #FFF3E0 |
| `deep_green` | #006152 | #00AD93 | #E2F9F6 |
| `sand` | #E9CCBE | #F7EDE8 | #F5F0ED |
| `black` | #000000 | #F3F3F3 | #FFFFFF |

### Semantics

- `dark_blue`: Primary system and blueprint elements, event bus, core infrastructure
- `rich_red`: Problems, broken coupling, error states
- `warm_yellow`: Legacy systems, warnings, cautionary states
- `deep_green`: Success, migrated or healthy states, consumers that are decoupled
- `light_blue`: Phase and column backgrounds, secondary UI elements
- `sand`: Neutral structural elements, borders, dividers
- `black`: Text (#000000), backgrounds (#F3F3F3), white space (#FFFFFF)

### Flows

How to draw a flow between parts of a system — a page, the blueprint, an
adapter, a vendor — so a person can follow it.

#### Use when

Showing how several parts work together over time, in an architecture
doc.

#### Do not use when

- One state machine's states and transitions.
  - `use_instead`: The generated state machine docs.
- One request and its answer.
  - `use_instead`: A sentence, or the operation's own docs.

#### Rules

- Start with an overview: a flowchart of the parts and what passes between
  them, in plain words, with what's optional labeled optional. Then one
  short sequence diagram per moment, such as starting, each line, a pause,
  a drop, stopping, each with only the parts it needs and five to fifteen
  arrows. One large diagram answering every question at once is hard to
  read.
- Show where each part runs. Group what runs in the browser in a box, and
  draw one system that runs in two places, such as the blueprint in the
  page and on the server, as two participants.
- Label each arrow with what the contracts name it: a request with its
  action or operationId, an event with its name. Describe in words only
  what isn't the blueprint's, such as a vendor's protocol or the audio.
- Say which way things go. Use one-way arrows, and name what moves, such
  as audio out and text back, rather than one two-way arrow.
- Give the arrow styles a short key: a request, its answer, an event, a
  frame on an open connection, a connection closing.
- Write diagrams in Mermaid in the Markdown, where GitHub draws them, and
  keep a semicolon out of a sequence diagram's message, which Mermaid
  reads as the end of a line.

#### Example

```text
packages/transcription/docs/transcription.md, "How the parts work together".
```
