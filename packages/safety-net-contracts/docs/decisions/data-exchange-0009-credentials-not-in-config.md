---
description: "`data-exchange-config.yaml` holds connection parameters only; credentials are injected at deploy time"
status: accepted
---

# Credentials not in config

## Context and Problem Statement

Where credentials for external services (API keys, certificates, OAuth tokens) live relative to `data-exchange-config.yaml`.

## Decision Drivers

- Credentials in a config file would end up in version control, violating secrets management best practice.
- ServiceNow separates credential records from spoke definitions; Salesforce separates Named Credentials from integration configuration.
- `data-exchange-config.yaml` is an overlay point that states share and version; it is not a secrets store.

## Considered Options

- **(A)** Credentials in `data-exchange-config.yaml` — simple but insecure
- **(B) ✓** Config file holds connection parameters only (endpoint URL, timeout, service version); credentials are injected at deploy time via environment variables or a state-configured secrets manager

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
