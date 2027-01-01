---
description: "Twelve discrete service types reflecting actual federal service interfaces; FDSH services prefixed `fdsh_`; IEVS sources as separate types"
status: accepted
---

# Service type model

## Context and Problem Statement

Whether to model federal service types at a functional abstraction level (grouping services by purpose) or at the level of individual federal service interfaces.

## Decision Drivers

- CMS FDSH is a routing layer, not a single service. It exposes discrete named services — SSA Composite, Verify Lawful Presence (VLP), IRS/FTI, Medicare, Verify Current Income (VCI) — each with its own endpoint, inputs, and return schema. Grouping them into a single type obscures what a call returns and makes result schema validation impossible.
- IEVS (7 CFR § 272.8) is a regulatory mandate requiring states to query four separate sources: SSA, IRS, state wage records (SWICA), and unemployment insurance (UIB). Each has incompatible response structures and update cycles. A single `income_verification` type cannot represent them accurately.
- States need to know exactly what each service returns in order to build their adapters. Service type names should reflect the actual federal service interface.
- VLP requires both an A-Number and an immigration document number to run. When only an A-Number is available, or when VLP returns "Institute Additional Verification," SAVE is the appropriate follow-up. The calling domain's rules implement this tier logic (consistent with Decision 6); `fdsh_vlp` and `save` are separate service types with different inputs and result schemas.

**Blueprint-defined service types:**

**FDSH services** — routed through the CMS Federal Data Services Hub. Field-level specs in CMS FDSH Business Service Definitions (see References).

| Service type | FDSH service | Adapter needs | What it returns | Mode |
|---|---|---|---|---|
| `fdsh_ssa` | SSA Composite | SSN, name, DOB; sub-components to request via `data` field (SSN verification, citizenship, Title II, incarceration — selectable) | SSN validity; U.S.-born citizenship status; Title II (RSDI/SSDI) benefit amount and status; incarceration status. See [Decision 11](data-exchange-0011-partial-results-for-multi-component-service-calls.md) for partial result handling. | Real-time |
| `fdsh_vlp` | Verify Lawful Presence | A-Number + immigration document number + document type | Class of Admission code; grant date; date of entry; Five Year Bar Met indicator; country of birth; country of citizenship at entry; SEVIS ID; sponsor indicator | Real-time |
| `fdsh_fti` | IRS / Federal Tax Information | SSN; tax year via `data` field (defaults to prior year) | MAGI income compatibility result (compatible or not); filing status; household size. Returns a flag, not raw figures. | Real-time |
| `fdsh_medicare` | Medicare | SSN or Medicare Beneficiary Identifier (MBI) | Medicare Part A enrollment status; Medicare Part B enrollment status | Real-time |
| `fdsh_vci` | Verify Current Income (Equifax) | SSN | Current employer-reported wages; employment status. Raw income figures, not a compatibility flag. Commercial service billed separately; optional. | Near real-time |

**IEVS sources** — 7 CFR § 272.8 requires states to query all four for SNAP; each is a separate system. Field-level specs in SSA data exchange manuals (see References).

| Service type | Source | Adapter needs | What it returns | Mode |
|---|---|---|---|---|
| `ssa_ievs` | SSA SVES / SOLQ | SSN; response record types to request via `data` field (Title II, Title XVI, 40-quarter work history — selectable) | SSN validation; Title II (RSDI/SSDI) benefit data; Title XVI (SSI) benefit data; 40-quarter work history | Batch or real-time |
| `irs_ievs` | IRS (direct IEVS batch) | SSN; tax year via `data` field | Prior-year unearned income — interest, dividends, capital gains. Raw figures, unlike `fdsh_fti`. | Batch |
| `swica` | State Wage Information Collection Agency | SSN (batch file) | Quarterly employer-reported wages by employer | Batch (quarterly) |
| `uib` | State unemployment system | SSN | UI claim status; weekly benefit amount; claim dates | Batch or real-time |

## Considered Options

- **(A)** Functional abstraction — group services by purpose (`income_verification`, `immigration_status`). Simpler type list but hides incompatible schemas; adapters cannot know what a call returns.
- **(B) ✓** Discrete service types per federal interface — each named service gets its own type; schemas are accurate; FDSH services prefixed `fdsh_` to make the routing layer visible.

## More Information

**Other federal services:** | Service type | Source | Adapter needs | What it returns | Mode |
|---|---|---|---|---|
| `save` | USCIS SAVE (direct) | A-Number or document number + document type. Step 2 is initiated by USCIS response, not the caller. Field-level specs in USCIS SAVE documentation (see References). | Step 1: USCIS status code; Class of Admission; country of birth; employment authorization indicator. Step 2 (if inconclusive): DHS narrative; expiration date; DHS comments. Used as fallback when `fdsh_vlp` cannot resolve. | Real-time |
| `enrollment_check` | Inter-state enrollment hub | SSN, state, program (varies by hub) | Duplicate enrollment indicator across states and programs | Batch or real-time |
| `incarceration_check` | SSA Prison Verification System (PUPS) | SSN (batch file) | Confinement status matched against SSA beneficiary records | Batch |

**Customization:** States extend per-service-type result schemas via OpenAPI overlay to capture additional fields returned by their specific external service endpoints. States that do not use a particular service simply do not configure an ExternalService entry for that type.

From [data-exchange-architecture](../data-exchange-architecture.md).
