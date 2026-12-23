# Architecture Docs

These rules are for each domain's own doc: the `{domain}-architecture.md` docs in `packages/safety-net-contracts/docs/`, `packages/transcription/docs/transcription.md` and `packages/decision-support/docs/decision-support.md`. Write one doc per domain, named and placed as core's [Package docs](../../packages/blueprint-core/docs/conventions/contract-files.md#package-docs) convention says: `{domain}-architecture.md`, or the domain's name alone.

The test for what belongs: does a reader need this to understand how the domain works, why a choice was made, or how to extend it with an overlay?

Some guidance below is for the safety-net domains only, and says so: citing federal regulations (CFR), regulatory requirements, writing for a policy analyst, and the vendor comparison.

## Structure

Write these sections in this order. Leave out an optional section that doesn't apply, rather than writing a placeholder.

### Overview

One paragraph: what the domain owns, what it produces, where its boundary sits, and the primary object and lifecycle it governs.

### What happens during {domain activity}

Numbered process steps in plain language. In a safety-net domain, cite the CFR where it applies.

### Regulatory requirements

Optional, and for safety-net domains. Processing clocks (program, deadline, citation) and program-specific rules that shape the design.

### Entity model

One subsection per entity: what it is, and its key fields in blueprint terms.

### {Domain object} lifecycle

A table of states (state, description), then the key transitions.

### SLA and deadline management

Optional: only when the domain has time-based requirements. A table of SLA types (type, starts when, pauses when, deadline).

### Domain events

A table of events (event, why it's needed, trigger, primary consumers).

### Contract artifacts

A table mapping each kind of contract to its file name.

### Key design decisions

A quick-reference table (number, title linked to its decision record, one-line summary). The decisions themselves are records of their own ([Decision records](#decision-records)).

### Customization

The [baseline constraints](#baseline-constraints) table, then one subsection per area an adopter can configure.

### Out of scope

Related concerns a reader might assume the domain owns, and where they actually live.

### Capability coverage

Standard platform capabilities and the blueprint's status for each, grouped by area ([Capability coverage table](#capability-coverage-table)).

### References

Regulatory citations, standards and related documents.

## Decision records

Write each design decision as a record of its own, an architecture decision record in the [MADR](https://adr.github.io/madr/) format, in the package's `docs/decisions/` folder, named and numbered as [Package docs](../../packages/blueprint-core/docs/conventions/contract-files.md#package-docs) says, in four digits: `intake-0003-short-title.md` for `intake-architecture.md`. List it in the doc's Key design decisions table.

Start it with front matter:

- `description`: One line, the same as its summary in the doc's table.
- `status`: `accepted`, `proposed`, or `superseded by intake-0012` when a later record replaces it. Keep a superseded record and its number.

Then these sections, in this order. Leave out an optional one that has nothing in it.

- **Context and Problem Statement:** One sentence naming the problem or constraint forcing the decision, then what is being chosen; not "whether to use X or Y". Then any background a reader needs before the options make sense.
- **Decision Drivers:** 2–4 bullets. Vendor comparisons and regulatory factors go here and nowhere else.
- **Considered Options:** Lettered A, B, C. Two or three realistic alternatives, each with what it gives and costs. The chosen one gets a checkmark.
- **Decision Outcome:** "Chosen option: B." then why, when the checkmark doesn't say it all.
  - **Consequences** (optional, a subsection): a limitation of the chosen option that implementers should know about, and how to address it.
- **More Information** (optional): a pointer to the doc's Customization section when a rejected option is one an adopter might still pursue; items left for later; and the doc the decision belongs to.

## Baseline constraints

List the elements an overlay must not remove. Cast a wide net: include anything whose removal would break regulatory compliance, records management or retention, audit, or coordination between domains.

The table has three columns: element, reason and decision. In the reason, cite the specific regulation (such as HIPAA, 45 CFR 164.312) or name the structural dependency; never "important for compliance".

## Capability coverage table

The table has three columns: capability, industry standard and blueprint status. In a safety-net domain, compare against Jira Service Management, ServiceNow, IBM Cúram and Salesforce Government Cloud.

The blueprint status is one of:

- **Planned:** On the roadmap, with a tracking issue.
- **Partial:** Some coverage exists.
- **Not in scope:** A deliberate decision that this is not a baseline concern. Give the reason: the domain that owns it, or the design rationale.
- **Adapter layer:** Left to the [adapter](../../packages/blueprint-core/docs/concepts/adapters.md), the code that connects the contracts to an outside system.
- **Gap:** Major platforms have it, the blueprint does not, and no decision has been made yet.

## Writing rules

- **Put rationale in decision records.** Rationale and vendor comparisons belong only in decision records. Elsewhere, link to the record instead of restating it.
- **Keep process sections free of implementation details:** no event names, field names or domain names. Write "a caseworker task is created", not "the workflow domain creates a task when application.submitted fires".
- **Say why.** Every field, state and process step says why it exists: a regulatory requirement (cite it), architectural reasoning (name the problem it solves), or an industry pattern (name who else does it this way). Vague purpose statements like "supports document management" are not reasons.
- **Write plainly.** In a safety-net domain, write for a policy analyst, not a software engineer. Avoid jargon ("signed URL", "polymorphic discriminator", "async quarantine"). If they wouldn't follow a sentence, rewrite it.
- **Put decisions across domains in a cross-cutting doc.** A decision that applies across domains belongs in a cross-cutting doc, such as [AI Services](../architecture/cross-cutting/ai-services.md), not a domain's doc. If a decision says "this applies blueprint-wide", move it out and leave a one-line pointer.
- **Link, never duplicate.** The test: if a reader changes a decision, can they find every place referencing it by following links?
- **Follow core's Package docs convention** for where a doc goes, its front matter and how it links ([Package docs](../../packages/blueprint-core/docs/conventions/contract-files.md#package-docs)).
- **Leave out the mock server.** It's development tooling, not architecture: no sections, decisions or capability rows about it.
