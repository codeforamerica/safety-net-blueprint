---
description: "One intake task per application with per-program status — programs under automated processing marked at task creation."
status: accepted
---

# Post-submission program routing — task creation and automated eligibility

## Context and Problem Statement

After submission, each program on a multi-program application has a different federally-mandated processing path. SNAP requires a caseworker immediately — the interview cannot be bypassed and expedited screening must happen within 1 business day of receipt. Medicaid requires automated determination via FDSH before a caseworker may be involved — creating a caseworker task before RTE runs is premature and may be entirely unnecessary if automated processing resolves the application. A model that treats all programs identically at submission either creates unnecessary caseworker tasks for Medicaid or misses the expedited SNAP screening deadline. The decision is how to route each program correctly at submission and how many intake tasks to create for a multi-program application.

## Decision Drivers

- All major integrated eligibility systems (CalSAWS, CBMS, Cúram, Salesforce PSS) treat intake review as application-scoped — one caseworker reviews all programs on one application; per-program tasks would duplicate that work
- Creating a caseworker task for Medicaid at submission is premature — the task may be unnecessary if RTE resolves the application automatically
- The blueprint cannot implement RTE (requires FDSH access), but must not preclude it; hardcoding "one task per program at submission" forces states to work around the baseline

## Considered Options

- **(A)** One task per program at submission — simple, but incorrect for Medicaid and creates redundant caseworker work for multi-program applications
- **(B)** ✓ One intake task per application; program-type-aware per-program status — single task covers all programs; per-program status tells the caseworker what's pending automated processing; configurable routing in #163 sets the initial status and subscribes to eligibility resolution events
- **(C)** Two-phase routing — one shared intake task at submission; program-specific tasks fan out after intake closes — avoids duplication but delays program-specific processing and doesn't reflect how RTE actually works (Medicaid RTE runs before intake screening, not after)

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
