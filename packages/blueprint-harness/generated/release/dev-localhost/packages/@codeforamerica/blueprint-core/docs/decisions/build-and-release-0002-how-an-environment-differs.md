---
description: "At release, an overlay for sign-in, then an env file filling every `${VAR}`; the environment's routing and other config travel in the release"
status: accepted
---

# How an environment differs

## Context and Problem Statement

How one deployment's contracts differ from another's, such as signing in through a state's identity provider in production and naming the caller in a sandbox, while the contracts are built once for every deployment.

## Decision Drivers

- The Twelve-Factor App splits build, release and run, and keeps what differs by deployment out of the build. Its config factor puts config in environment variables and advises against named environments.
- Most of what differs is a value, such as an address or a policy threshold. A value can be anywhere in the contracts, including in a ruleset whose graph is generated from it.
- One thing differs in shape: how callers sign in. A sandbox names the caller in a header; production uses the state's identity provider. A variable can't change a scheme's type.
- Kustomize writes what differs in one environment as an overlay on a shared base, and Flux substitutes `${VAR}`s across the result afterward. The set already uses OpenAPI overlays for a state's changes.
- Release doesn't regenerate, so an overlay that changed a ruleset, a state machine or a composition at release would leave what was generated from it stale.
- Everything released is published, so a secret stays with what runs.

## Considered Options

| Option | Considered | Chosen |
|--------|------------|--------|
| `${VAR}` placeholders filled in at build, with `x-environments` markers to keep a node only in some environments | Yes | No |
| An overlay per environment that can change anything, applied at release | Yes | No |
| `${VAR}`s left for what runs the contracts to fill in | Yes | No |
| An overlay per environment for sign-in only, then an env file filling every `${VAR}`, both at release | Yes | **Yes** |

Filling in at build meant a build per environment, and markers spread what differs by environment through the contracts. An overlay that can change anything at release can change what generation read, leaving its output stale. Left for what runs them, `${VAR}`s reach a rules engine as text where it needs a number. Limiting the overlay to sign-in and filling every value at release, as Flux does after a Kustomize overlay, builds once, keeps what was generated consistent with its source, and gives every document the same value.

An event's type is the same in every deployment, as CloudEvents gives a type to whoever defines it. Which deployment sent an event is its `source`, from the set's `events.source`.

*Reconsider if:* Environments multiply to the point that each overlay repeats most of another's, which Twelve-Factor's warning about named environments is about.

## More Information

From [build-and-release](../concepts/build-and-release.md).
