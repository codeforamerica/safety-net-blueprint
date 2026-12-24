---
description: "The owning domain serves a composition another domain needs, named for what it holds; the reader maps it into its own model if its vocabulary differs."
status: accepted
---

# Compositions for other domains

## Context and Problem Statement

When one domain needs another domain's data assembled or reduced in a way its resources don't give, which domain declares that composition.

## Decision Drivers

- The owning domain knows its own records. A composition it declares stays right when those records change; one the reader declares over the owner's resources breaks with each change, and the owner can't see it break.
- Domain-driven design has the owner publish a stable way in for others (an *open host service*), and has the reader translate what's published into its own model in its own domain (an *anti-corruption layer*). The two are used together: the owner controls the shape it publishes, and the reader controls its own vocabulary.
- An owner that serves a composition for a reader can come to depend on that reader. Naming the composition for what it holds, such as `householdIncome`, rather than for who reads it, such as `eligibilityView`, keeps the owner from knowing its readers and lets a second reader use it.
- A reader that has to work when the owner is down, or reads in bulk, needs its own copy built from the owner's events instead (a read model, in CQRS terms).

## Considered Options

- **(A)** The reader declares the composition over the owner's resources — the reader gets exactly its shape; it depends on the owner's records, not a published contract
- **(B) ✓** The owner declares it, for the reader's need, named for what it holds — the owner controls the shape; the reader maps it into its own model if its vocabulary differs
- **(C)** The reader keeps a copy built from the owner's events — works without the owner; a second copy to keep in step; used only where a call each time won't do

## Decision Outcome

Chosen option: B.

The owner declares it (B). A domain reads another only through what that domain publishes — its resources and its compositions. See the [cross-domain communication pattern](../patterns/cross-domain-communication.md).

## More Information

From [resource-composition](../concepts/resource-composition.md).
