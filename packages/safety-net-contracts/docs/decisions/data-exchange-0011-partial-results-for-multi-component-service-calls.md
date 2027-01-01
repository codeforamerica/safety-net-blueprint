---
description: "Calls with selectable sub-components resolve to `completed` with `matchStatus: partial`; consumers evaluate sufficiency"
status: accepted
---

# Partial results for multi-component service calls

## Context and Problem Statement

How service calls with selectable sub-components resolve when some sub-components are unavailable or return no match.

`fdsh_ssa` is the primary case — callers select which sub-components to request (SSN validation, citizenship, Title II benefits, incarceration), and any of those sub-components may be unavailable if an upstream SSA source does not respond. `ssa_ievs` has a similar structure, with selectable response record types.

## Decision Drivers

- Treating any unavailable sub-component as a full call failure discards useful data from the sub-components that did respond and forces a full retry.
- Adding a new `partial` lifecycle state complicates the state machine and every consumer.
- The calling domain is best positioned to decide whether the returned sub-components are sufficient to proceed — for example, a citizenship result may be sufficient to continue even if the Title II benefit amount is unavailable.
- `inconclusive` and `unavailable` are meaningfully different: `inconclusive` means data was returned but a match could not be determined (may need manual review); `unavailable` means the source did not respond (may warrant retry).

## Considered Options

- **(A)** `failed` — any unavailable sub-component fails the whole call; useful sub-results discarded.
- **(B)** New `partial` lifecycle state — adds complexity to the state machine and all consumers.
- **(C) ✓** `completed` with `matchStatus: partial` — call resolves as completed; unavailable sub-components carry `matchStatus: unavailable`; sub-components that returned data but could not be matched carry `matchStatus: inconclusive`; consumer evaluates sufficiency.

**Sub-result structure:** Absent sub-results appear as objects with `matchStatus: unavailable` rather than being omitted. Named properties per sub-component (e.g., `citizenshipResult`, `titleIIResult`) allow each to carry its own typed schema.

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
