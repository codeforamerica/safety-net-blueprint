---
description: "Have a model or a vendor's service read unstructured content, such as a conversation, and propose suggestions for a person to review."
---

# Analysis

This pattern describes how an analysis service would produce suggestions; no package implements one yet.

## Summary

A model or a vendor's service reads unstructured content, such as a conversation or a document, beside the record it bears on, and proposes changes and things for a person to look into. It sits behind an [adapter](../../../blueprint-core/docs/patterns/adapter.md) that whoever runs the system runs, in the domain that owns the content. Everything it produces is a [suggestion](../decision-support.md#suggestion), which a person accepts before any record changes.

## Use when

- Getting the answer takes judging what unstructured content means: what a customer said on a call, what a receipt shows, whether a scanned document is legible.
- The answer may differ from one run to the next, or from one model or vendor to another, and that's acceptable because a person checks it before it counts.

## Don't use when

- The answer follows from structured data by a rule that has to give the same answer every time, such as whether an order's total is over a limit.
  - `use_instead`: A [ruleset](../../../blueprint-core/docs/concepts/rules-contracts.md), run by a state machine's `evaluate:` step, with no adapter. The rules live in the contracts; analysis lives behind an adapter.
- Checking a fact with an outside authority, such as whether an address exists.
  - `use_instead`: A request-and-answer [adapter](../../../blueprint-core/docs/patterns/adapter.md), or an [async command](../../../blueprint-core/docs/patterns/cross-domain-communication.md#async-command) when the answer comes later.
- Turning a live stream into its content, such as speech into transcript lines.
  - `use_instead`: The [browser-to-vendor stream](../../../blueprint-core/docs/patterns/browser-vendor-stream.md); analysis reads what that produces.

## Rules

- Never let analysis change a record or create suggestions itself. The adapter returns its proposals, and the state machine of the domain that called it creates each as a suggestion, with the `createSuggestion` operation. Suggestions are either `operation` suggestions, which propose a change and carry the call that would make it, or `informing` suggestions, which point something out without proposing anything. A person accepts a proposed change before it's made, and accepting makes it through the record's own operation, as that person.
- Put it in the domain that owns what it reads, such as transcript analysis beside transcripts, so a contract set gets it with that domain. Don't make analysis a domain of its own: it has no records of its own, only the transcript or document it read.
- Give each kind of content its own adapter contract, not each domain and not each technique. A transcript and a document differ in timing, in what a result cites and in what runs behind them. Filling a schema, asking a language model and calling a document service are ways to implement one adapter, and the contract doesn't say which was chosen. One deployment may point several adapters at one model.
- Keep the model or vendor behind the adapter; no contract names one. A deployment that runs two services for one kind of content, such as one for changes and one for things to look into, combines them behind its adapter.
- Tie every result to the records it came from, such as the transcript entries that hold the lines, as the suggestion's `evidence`, so a person can check it. Each piece of evidence names a record by `sourceType` and `sourceId`, and, for a suggestion whose call carries a JSON Patch, the `path` of the change it backs up. The kinds of record evidence can cite are entries of the `suggestion-evidence-sources` registry.
- Set a suggestion's `confidence` only from a source whose scores are measured, such as a document-reading service. A language model, the kind of model behind chat assistants, gives an estimate that is text it generated, not a measured probability.
- Put rules that give the same answer every time beside analysis, not inside it. The suggestions a ruleset leads to and the ones analysis proposes land in the same list, so a person sees both in one place. Each names what proposed it with `authorType` and `authorId`: for a ruleset's, the record whose state machine ran it, such as `authorType: ticket`.

## Example

During a support call, the transcript's state machine calls a transcript analysis adapter, which reads the conversation so far and the customer's ticket, and proposes changing the ticket's product to the one the customer named, citing the lines that said so. The state machine creates that proposal as a suggestion. The support agent accepts it, and the ticket's own update operation makes the change. A ruleset run by the ticket's state machine points out that the ticket has no contact email, in the same list of suggestions.

## Rationale

[Decision Support Domain](../decision-support.md)
