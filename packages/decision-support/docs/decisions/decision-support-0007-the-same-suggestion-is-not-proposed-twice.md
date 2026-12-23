---
description: "The call, with a patch's new ids in order; or the subject and category"
status: accepted
---

# The same suggestion is not proposed twice

## Context and Problem Statement

A service that re-reads a whole conversation keeps
finding the same changes, so how sameness is judged decides whether a person
sees one twice, or one already turned down.

## Decision Drivers

- A proposed change differing in anything at all — even a note — is a
  different change, and a person may accept it after dismissing the first.
- A model rewords the same point from one reading to the next, so a message is
  not what identifies an informing suggestion.
- Personal values should not be readable from whatever is kept to compare.
- A model chooses a new id for each record it proposes, every time it reads, so
  the same new member comes with a different id each time.
- Headers say how a request is sent, not what it changes.

## Considered Options

- **(A)** Compare everything, the message included. A reworded point gets
  through.
- **(B)** Each operation and category declares which fields identify it. It
  needs a new extension on every operation a suggestion can name, and a schema
  in each category's registry entry.
- **(C) ✓** A proposed change is identified by its call: the operation, its
  path and query parameters, and its body. In a patch, the ids of records it
  creates are read in their order of appearance, so the same new member under a
  fresh id matches. An informing suggestion is identified by its subject, the
  field within it, and its category — or, with no category, its message. A
  proposal matching one still open, or one dismissed, is refused. The
  comparison is a keyed hash of those values, normalized, so they cannot be
  read back from it.

## Decision Outcome

Chosen option: C.

## More Information

From [decision-support](../decision-support.md).
