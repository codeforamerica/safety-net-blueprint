---
description: "Both application-level and member-level programs lists."
status: accepted
---

# Programs applied for — placement

## Context and Problem Statement

Programs-applied-for serves two distinct purposes that operate at different levels. At submission, the agency needs a household-level list — which programs the household intends to apply for — to route the application and trigger program-specific automated processing (SNAP expedited screening, Medicaid real-time eligibility). After submission, eligibility determination operates per person per program — Medicaid evaluates each member individually, and SNAP allows individual members to be excluded. Tracking only at the application level loses individual intent; tracking only at the member level removes the household-level routing flag needed at submission. The decision is whether to maintain one list, the other, or both.

## Decision Drivers

- All major vendors track programs at the application level — this part is universal. Per-member tracking is less standardized: Cúram and CalSAWS use a boolean on the member; Pega infers member intent from eligibility rules.
- Vendors that rely on the eligibility engine cannot distinguish an ineligible member from one who voluntarily opted out — that distinction is lost at intake

## Considered Options

- **(A)** Application level only — one programs list on Application, member-level distinction inferred downstream
- **(B)** Member level only — each ApplicationMember has a `programs` list; application-level programs list derived from member data
- **(C)** ✓ Both — Application has a programs list (screening/routing flag — which programs the household intends to apply for, used at submission for queue routing, expedited screening, and automated eligibility triggering), ApplicationMember has a `programs` list (individual intent — which members are applying for which programs); eligibility determination operates at the member level via `member.programs`; makes voluntary non-application explicit; gives eligibility a clean input

## Decision Outcome

Chosen option: C.

## More Information

From [intake-architecture](../intake-architecture.md).
