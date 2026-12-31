---
description: "The infrastructure the rest of the system shares: the event log, registries, metrics and timers."
---

# Platform

## Overview

The platform is the part of the system every [contract set](guides/contract-sets.md)
gets, whatever other domains it has. It keeps one
[log of every event](../base-contracts/domains/platform/platform-events-openapi.yaml)
every domain sends, never changed once written, so you can follow a chain of
causes across domains. It serves the
[registries](../base-contracts/domains/platform/platform-registries-openapi.yaml),
fixed lookup lists, such as the policies your forms cite. And it works out
[metrics](../base-contracts/domains/platform/platform-metrics-openapi.yaml),
such as how many applications were submitted this week, from each domain's
records. Any state machine can
also ask it for a callback later, such as a deadline or a reminder, through
its [timer procedures](concepts/timers.md).

Use it to follow what happened across domains, to read the lists your
contracts refer to, and to measure how work is going, without writing an
endpoint for any of them.

## Limits

- **Events are never changed.** To correct one, publish another.
- **Registries change with your contracts.** Edit the file and build.
- **You run the timer service.** The platform records deadlines and reminders;
  your [timer service](concepts/timers.md) calls back.
