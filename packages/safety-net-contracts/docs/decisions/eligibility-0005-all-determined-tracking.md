---
description: "Eligibility tracks Decision terminal states internally and fires one all-determined event when the last resolves"
status: accepted
---

# All-determined tracking

## Context and Problem Statement

How Eligibility knows when all person-program combinations for an application are resolved so it can fire the all-determined signal.

## Considered Options

- **(A)** ✓ Eligibility tracks Decision terminal states internally on the Determination; when the last pending Decision resolves, Eligibility fires `eligibility.determination.completed`
- **(B)** Intake tracks which determination events it has received and fires a signal when the count matches the expected set

## Decision Outcome

Chosen option: A.

Option A is the right owner: the entity that owns the Decisions can directly observe when the last one resolves. Option B requires Intake to know in advance how many person-program combinations exist, which is not always deterministic — some members may be found categorically ineligible before evaluation completes, reducing the expected count.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
