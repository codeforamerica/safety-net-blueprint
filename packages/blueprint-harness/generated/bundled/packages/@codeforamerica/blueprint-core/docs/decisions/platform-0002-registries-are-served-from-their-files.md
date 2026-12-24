---
description: "One generic API for every registry type, nothing stored"
status: accepted
---

# Registries are served from their files

## Context and Problem Statement

Registries are lists the contracts declare — policies,
patterns, services — and how they are read decides whether each new type needs
an API written for it.

## Decision Drivers

- Registry types are added often, by any domain; an endpoint per type is work
  that adds nothing.
- An entry has one source of truth — its file — so a stored copy could only
  drift from it.

## Considered Options

- **(A)** An API, and a stored collection, per registry type.
- **(B) ✓** One generic API reading every registry file by the domain that owns
  it and its type. Files of one domain's type combine, and an entry id declared
  twice fails at boot.

## Decision Outcome

Chosen option: B.

## More Information

From [platform](../concepts/platform.md).
