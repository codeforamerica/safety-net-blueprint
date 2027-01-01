---
description: "Two-level: Determination per application contains Decisions per person per program"
status: accepted
---

# Determination entity model

## Context and Problem Statement

How to structure the eligibility outcome record — whether a single record per application is sufficient, or whether a two-level structure is needed (application-level record containing per-person per-program decisions).

## Decision Drivers

- Programs have different eligibility criteria: a household member may qualify for Medicaid but not SNAP; SNAP evaluates the household as a unit while Medicaid evaluates each person individually for MAGI
- Each program needs its own Notice of Action: SNAP's goes to the household (7 CFR § 273.10(g)(1)), and Medicaid's covers each decision affecting an applicant's eligibility (42 CFR § 435.917(a)). A household can have different outcomes per program and per member — a flat application-level record cannot produce this without embedding the per-member structure anyway

## Considered Options

- **(A)** One determination record per application with a flat approved/denied status
- **(B)** ✓ Determination (per application) containing Decision records (per person per program); Determination status derived from the aggregate state of its Decisions

## Decision Outcome

Chosen option: B.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
