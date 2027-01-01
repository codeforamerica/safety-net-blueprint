---
description: "What the safety net's domain docs add to the framework's rules for writing a domain's doc: regulations, who reads them, and the products they're compared with."
---

# Writing Domain Docs

The safety net's domain docs, the `{domain}-architecture.md` docs in this package's `docs/` folder, follow core's [Docs](../../../blueprint-core/docs/conventions/docs.md) convention: its sections, decision records, baseline constraints, capability coverage and diagrams. These rules add what the safety net programs need.

## Regulations

- In "What happens during {domain activity}", cite the federal regulation each step comes from, by its section of the Code of Federal Regulations (CFR), such as 7 CFR 273.2 for applying for SNAP.
- After that section, add a **Regulatory requirements** section: the processing clocks (program, deadline, citation) and the program rules that shape the design. Leave it out of a domain no regulation shapes.
- In the baseline constraints table, cite the specific regulation behind each element, such as HIPAA, 45 CFR 164.312. See [Compliance](compliance.md) for what the programs' regulations ask of their data.

## Readers

Write for a policy analyst, someone who knows the programs and their rules but doesn't write software. If a policy analyst wouldn't follow a sentence, rewrite it.

## Capability coverage

In the capability coverage table, compare each capability with Jira Service Management, ServiceNow, IBM Cúram and Salesforce Government Cloud, the products a state agency would otherwise buy for this work.

## Decisions across domains

A decision that applies to every safety net domain goes in [Domain Design](domain-design.md), or in a doc of its own beside it, not in one domain's doc.
