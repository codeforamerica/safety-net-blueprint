---
description: "What the safety net programs' regulations ask of their data."
---

# Compliance

What the safety net programs' regulations ask of their data, beside the framework's [API Architecture](../../../blueprint-core/docs/concepts/api-architecture.md).

| Concern | Notes |
|---------|-------|
| Data retention | Retention periods are program-specific. |
| Right to deletion | Must balance client rights against audit requirements. Application data may be anonymized rather than deleted. |
| Regulatory references | SNAP (7 CFR 272.1), Medicaid (42 CFR 431.17), TANF (45 CFR 265.2), HIPAA (Medicaid health info), FERPA (education data) |

## Data classifications

The values a field's [`x-data-classification`](../../../blueprint-core/docs/conventions/extensions.md#x-data-classification), or an annotation's `dataClassification`, can take, and the laws that govern each in a benefits program. The framework has `pii` and `phi`; the safety net contracts add `fti`, `phi-behavioral` and `cjis` with an overlay, [src/overlays/data-classification.yaml](../../src/overlays/data-classification.yaml), wherever they're used.

- `pii`: names, Social Security numbers, dates of birth, addresses and other data that identifies a person. Governed by state privacy laws and, for data from federal agencies, the Privacy Act (5 U.S.C. § 552a).
- `phi`: health and medical data governed by HIPAA, including health information in Medicaid records and health information received from CMS's Federal Data Services Hub (FDSH).
- `fti`: income, tax records and other data received from the IRS under 26 U.S.C. § 6103. Governed by IRS Publication 1075, which requires FIPS 140-validated encryption in transit and, in cloud environments, at rest. To meet Pub. 1075's audit requirements, give an event about FTI [`authid` and `authtype`](../../../blueprint-core/docs/conventions/events.md#attributes).
- `phi-behavioral`: behavioral health information, such as mental health or substance use treatment, which often has stricter rules than other health information.
- `cjis`: criminal justice information, as the FBI's Criminal Justice Information Services policy defines it.

Detailed compliance mapping is state-specific. States should map these requirements to their field-level handling.
