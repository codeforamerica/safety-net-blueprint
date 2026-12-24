---
description: "A member's roles are on ApplicationMember; how any two people are related is a PersonRelationship record, stored in both directions"
status: accepted
---

# Relationships between any two people are PersonRelationship records

## Context and Problem Statement

Where an application records how its people are related.
[Decision 1](intake-0001-role-vs-relationship-on-applicationmember.md) kept a
member's role in the application apart from their family relationship, with a
`relationship` field on `ApplicationMember` naming the member's relationship to
the primary applicant. [Decision 6](intake-0006-member-to-member-relationship-matrix-magi.md)
chose that field over recording the relationship between every two members,
and accepted that it misses one MAGI case: a child no one claims as a tax
dependent counts in the household of a parent who isn't the primary applicant.
The contracts were later rewritten to the blueprint's application data model,
field for field, and that model records relationships between any two people.

## Decision Drivers

- Role and family relationship are different facts, and a person can have
  both, so they stay apart, as Decision 1 chose.
- Medicaid's MAGI household rules (42 CFR § 435.603) sometimes need the
  relationship between two people neither of whom is the primary applicant.
- Child support needs a relationship to a parent who may not be a member at
  all, such as a parent living outside the home.
- Cúram and MAGI-in-the-Cloud record the relationship between every two people.

## Considered Options

- **(A)** A `relationship` field on `ApplicationMember`, relative to the primary
  applicant, as Decisions 1 and 6 chose.
- **(B) ✓** A `roles` list on `ApplicationMember`, and a `PersonRelationship`
  record for each pair of people, in each direction.

## Decision Outcome

Chosen option: B. `ApplicationMember.roles` lists the member's roles in the
application. An application's `PersonRelationship` records, at
`/applications/{applicationId}/person-relationships`, each say how one person,
`from`, is related to another, `to`, with one or more `relationshipTypes`, such
as `parent` or `spouse`. `from` and `to` each name a member or one of the
application's other people. Both directions are stored, a `parent` record and a
`child` record, so listing by `from` gives each person's own view. This
replaces [Decision 1](intake-0001-role-vs-relationship-on-applicationmember.md)
and [Decision 6](intake-0006-member-to-member-relationship-matrix-magi.md).
Decision 1's choice, that role and relationship are separate fields, still
holds.

### Consequences

An application with N people has up to N×(N−1) relationship records. Nothing
creates the reverse record: whoever writes one direction writes the other too.
`ApplicationMember` has no `relationship` field; a client that wants a member's
relationship to the primary applicant reads it from the records.

## More Information

From [intake-architecture](../intake-architecture.md).
