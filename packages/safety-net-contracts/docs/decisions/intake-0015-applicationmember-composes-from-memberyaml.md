---
description: "`allOf` composition — structural alignment with eligibility's MemberContext enforced by the schema hierarchy."
status: superseded by intake-0021
---

# ApplicationMember composes from member.yaml

## Context and Problem Statement

`ApplicationMember` and the eligibility domain's `MemberContext` both describe the same person at different pipeline stages and share a substantial set of demographic fields. Without a shared base schema, these definitions are maintained independently and can drift: a field added to one must be manually added to the other to stay aligned. The question is whether `ApplicationMember` should duplicate those fields inline — accepting the drift risk — or compose from a shared `member.yaml` schema, making the alignment mechanically enforced.

## Decision Drivers

- `allOf` composition makes the alignment mechanically enforced: fields added to `member.yaml` propagate to all consuming schemas automatically; the pattern is already established for `household.yaml`

## More Information

From [intake-architecture](../intake-architecture.md).
