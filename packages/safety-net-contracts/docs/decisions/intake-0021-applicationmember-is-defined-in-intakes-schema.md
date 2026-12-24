---
description: "ApplicationMember's fields are written out in intake-schema.yaml; intake and the eligibility adapter share the common schemas for income, assets, employment, health, identity and contact"
status: accepted
---

# ApplicationMember is defined in intake's schema

## Context and Problem Statement

Where an application member's fields are defined.
[Decision 15](intake-0015-applicationmember-composes-from-memberyaml.md) chose
a shared `member.yaml` that `ApplicationMember` and the eligibility adapter's
`MemberContext` would both build on with `allOf`, so the two couldn't drift
apart. `member.yaml` was built, then removed when intake's schemas were
rewritten to the blueprint's application data model, field for field.

## Decision Drivers

- The data model describes a member as an applicant answers about them:
  personal information, contact, residency, citizenship, disability,
  pregnancy and the rest, each its own object. `member.yaml`'s flat list of
  demographic fields didn't match it.
- The eligibility adapter's `MemberContext` doesn't repeat a member's
  demographics. It carries the member's income, expenses, assets, employment
  and health coverage, and is open to more.
- Those records, and identity and contact fields, are already shared: intake
  and the adapter both point at `src/common/schemas/`.

## Considered Options

- **(A)** A shared `member.yaml` that `ApplicationMember` and `MemberContext`
  extend, as Decision 15 chose.
- **(B) ✓** `ApplicationMember` defined in `intake-schema.yaml`, with the
  shared pieces taken from `src/common/schemas/`.

## Decision Outcome

Chosen option: B. `ApplicationMember`, in `intake-schema.yaml`, lists its
fields itself: `roles`, `programsAppliedFor`, `personId`, and an object for
each topic, such as `personalInformation` and `citizenship`. The fields both
domains use, such as a Social Security number, a date of birth, an address and
income records, come from `src/common/schemas/`. This replaces
[Decision 15](intake-0015-applicationmember-composes-from-memberyaml.md).

### Consequences

Nothing checks that `MemberContext` and `ApplicationMember` agree beyond the
common schemas they share. A demographic field the adapter needs, such as a
date of birth, is added to `MemberContext` with an overlay or a change to the
adapter's contract, pointing at the common schema where there is one.

## More Information

From [intake-architecture](../intake-architecture.md).
