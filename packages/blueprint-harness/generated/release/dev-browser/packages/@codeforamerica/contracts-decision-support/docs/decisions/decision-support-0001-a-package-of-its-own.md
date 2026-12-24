---
description: "Not on platform, not in any one domain, not in the framework"
status: accepted
---

# A package of its own

## Context and Problem Statement

Every domain can have something to suggest, and not
every contract set wants suggestions at all, so where Suggestion is defined
decides who can use it and who has to carry it.

## Decision Drivers

- Suggestions come from rules and people as well as assistants, and about
  records in any domain.
- Suggestion has a lifecycle and decisions of its own; platform holds only
  infrastructure (see [Platform](../../../blueprint-core/docs/decisions/platform-0003-the-platform-is-infrastructure-only.md)).
- The framework holds only the contracts for its own features, such as events,
  timers and registries ([Target architecture](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/target-architecture.md),
  principle 5). Suggestion is a domain's model, with words of its own.
- Clinical decision support is the established name for this: its standard,
  HL7 CDS Hooks, returns suggestions carrying actions to perform, and records
  whether each was accepted or overridden, and why.

## Considered Options

- **(A)** In the domain of its first use — intake, in the safety net
  contracts. Another domain could not use it, and neither could another set.
- **(B)** On platform. Every contract set would carry it, wanted or not.
- **(C)** In the framework, as a domain a set opts into. The framework would
  then hold a domain's model.
- **(D) ✓** A package of its own, the `decision-support` domain, which a set
  includes by depending on it, as it does any other domain. The kinds of
  record a suggestion names are registries the package leaves empty, which
  whoever uses it fills.

## Decision Outcome

Chosen option: D.

## More Information

From [decision-support](../decision-support.md).
