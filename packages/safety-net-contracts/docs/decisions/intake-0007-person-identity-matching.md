---
description: "Matching triggered at submission; synchronous vs. asynchronous is an implementation choice."
status: accepted
---

# Person identity matching

## Context and Problem Statement

When a household submits an application, the people in it may have prior application history or existing case records in the system. Without matching submitted applicants to existing person records, each application creates new person records — leading to duplicates, broken links to prior history, and eligibility determinations that can't account for prior benefit receipt. The question is whether to build identity matching into the intake contract (making `personId` a defined field on `ApplicationMember`) and when in the process to trigger it.

## Decision Drivers

- All major vendors match within the same system; Cúram creates unresolved records at submission and resolves them afterward; Salesforce and Pega match at record creation
- Triggering at submission is the right moment: the caseworker should see prior history when they open the application for review; deferring loses that context

## Decision Outcome

Identity matching is triggered at submission. `ApplicationMember` carries a nullable `personId` field populated by the matching process. Whether the implementation calls the identity service synchronously or asynchronously is left to the implementor.

## More Information

From [intake-architecture](../intake-architecture.md).
