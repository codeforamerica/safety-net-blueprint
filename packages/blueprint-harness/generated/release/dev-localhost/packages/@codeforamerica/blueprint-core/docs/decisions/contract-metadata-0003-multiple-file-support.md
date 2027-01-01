---
description: "Both policy and annotation files support splitting for scale"
status: accepted
---

# Multiple file support

## Context and Problem Statement

Whether policy and annotation data must fit in a single file per type,
or whether multiple files can be merged at build time so large registries can be split by program
or topic without changing how tooling consumes them.

## Decision Drivers

- ServiceNow GRC organizes Authority Documents by program (SNAP CFR, Medicaid CFR, HIPAA, etc.) as
  separate records — there is no single monolithic policy file. File-per-program organization is the
  standard pattern in compliance management.
- Collibra and Apache Atlas both use database-backed stores where policies and classification types
  are individual records rather than entries in a single file. The multi-file pattern mirrors this:
  each file is conceptually a batch of records, not a schema definition.
- A single `platform-registry-policies.yaml` becomes unwieldy as the baseline grows to cover all
  programs (SNAP, Medicaid, CHIP, TANF, WIC) with their CFR citations. File-per-program
  organization improves maintainability.
- The build pipeline already processes all YAML files in the contracts directory, so discovery
  by glob pattern requires no pipeline changes.

## Considered Options

- **(A)** Single file per type; splitting requires a schema change.
- **(B)** ✓ Multiple files supported via glob discovery (`platform-registry-policies*.yaml`,
  `{domain}-annotations*.yaml`). Files are merged by the validator and TypeScript generator.

## Decision Outcome

Chosen option: glob discovery.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
