---
description: "Per-type retention configuration using the `config_managed_resources` pattern."
status: accepted
---

# DocumentType as config-managed resource

## Context and Problem Statement

How to manage document types so states can add program-specific types and configure per-type retention schedules without contract changes, while providing a consistent baseline.

## Decision Drivers

- Baseline types (pay stub, bank statement, birth certificate, lease agreement, utility bill) are common across states and programs. Seeding them via configuration provides a consistent starting point.
- States need to add program-specific types (tribal enrollment documents, state-specific income verification forms, etc.) without requiring a contract change.
- The blueprint's `config_managed_resources` pattern (defined in the [API conventions](../../../blueprint-core/docs/conventions/resources.md)) uses a `source` field (`system` vs. `user`) to distinguish seeded from runtime-created entities and gates deletion accordingly. This pattern is already established for other config-managed resources.
- Per-type retention configuration follows the Laserfiche and Hyland OnBase model — each record type carries its own retention schedule rather than relying on a global default.

## Considered Options

- **(A)** Hardcoded enum — document types are a fixed contract enum
- **(B)** Runtime-only — all types created via API, none seeded
- **(C)** ✓ Config-managed — baseline types seeded via `document-management-config.yaml`; states add more at runtime; `source` field distinguishes them; per-type `retentionYears` and `retentionTrigger`

## Decision Outcome

Chosen option: C.

## More Information

**Customization:** See [Customization — Document types](../document-management-architecture.md#document-types) for how states configure baseline types and add program-specific ones.

From [document-management-architecture](../document-management-architecture.md).
