---
description: "Whether all household members should be matched against person records, or only those applying for benefits."
status: accepted
---

# Match only applying members

## Context and Problem Statement

Whether all household members should be matched against person records, or only those applying for benefits.

## Decision Outcome

Only members with a non-empty `programsApplyingFor` are matched. Household members counted for size only (e.g., non-citizen members counted for SNAP household size but not applying for Medicaid) have no reason to appear in the person registry at application time. This determination is made by Client Management based on the member record it fetches — the `application.submitted` event carries all `memberIds` and Client Management filters.

## More Information

From [client-management-architecture](../client-management-architecture.md).
