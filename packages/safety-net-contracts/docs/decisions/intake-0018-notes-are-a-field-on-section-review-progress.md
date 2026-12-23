---
description: "`notes` object on ReviewProgress state — text content with format flag, section-scoped by URL, no separate resource."
status: accepted
---

# Notes are a field on section review progress

## Context and Problem Statement

Caseworkers need to capture observations during review — interview notes, section-specific comments, flags for follow-up. The question is whether section-level caseworker notes are a separate resource or a field on the per-section review progress state.

## Decision Drivers

- Section notes are scoped to exactly one section — the same scope as a review progress entry. There is no cross-section note query requirement at the intake level.
- Storing notes as a field on the per-section state resource eliminates a separate endpoint and keeps section data co-located at one URL, written and read through the same composition state endpoint.
- States that need richer note management — authorship history, attachments, visibility controls — can extend the `notes` field or add a separate notes endpoint via overlay.

## Decision Outcome

`notes` is a nullable object field on the per-section `ReviewProgress` state — `{ text: string, textFormat: plain | markdown | html }` — written and read at `/applications/{applicationId}/review-progress/{section}` alongside the section status. The `additionalProperties: true` flag on the `notes` object allows states to extend it with additional fields (visibility controls, note type, authorship) via overlay without modifying the baseline schema.

## More Information

From [intake-architecture](../intake-architecture.md).
