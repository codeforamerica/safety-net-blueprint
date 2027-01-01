---
description: "Every state machine has the framework's timer procedures without naming them, as every Smithy model includes its prelude; a machine declares its own guards and procedures and inherits from no other file"
status: accepted
---

# Every state machine has the framework's procedures

## Context and Problem Statement

A state machine sets and cancels timers by calling two procedures,
`requestTimer` and `cancelTimer`, which send the timer service's events (see
[timers](../concepts/timers.md)). Timers are part of the framework, so every
contract set, the contracts one system is built from, has them. Any machine
may need them, including one in a package: contracts someone publishes for
other sets to use. How does a state machine get the framework's procedures?

## Decision Drivers

- **One copy.** The procedures should be written once, in the framework, not
  repeated in every contract set where copies can drift apart.
- **They work from a package.** A package's state machines can't reach into
  the contract set that uses them, so the procedures have to come from
  somewhere every package can reach.
- **Each domain stands on its own.** A machine shouldn't depend on another
  domain's files for its guards or procedures.
- **Nothing to remember.** A machine shouldn't fail to set a timer because it
  left out a line.

## Considered Options

- **(A)** Each contract set writes its own copy of the procedures. Copies
  drift apart, and a package can't use the set's copy.
- **(B)** Each machine names the framework's file to inherit from. It's
  explicit, but every machine that uses timers has to say it, and naming a
  file to inherit from would also let a machine inherit from another
  domain's file.
- **(C) ✓** Every state machine has the framework's procedures without
  naming them.

## Decision Outcome

Chosen option: C. The framework's procedures live in its
`domains/platform/platform-state-machine.yaml`, and every state machine has
them. A machine's own procedures, and those declared at the top of its
document for all its machines, win over the framework's where they share a
name.

A machine inherits from no other file. Its guards and procedures are its own,
its document's or the framework's, so a domain never depends on another's
for them. A guard that only checks the caller's role is written in place with
`actors:` ([guards check the caller's roles](identity-access-0005-guards-check-the-callers-roles.md)).

## More Information

From [timers](../concepts/timers.md).

This is [Smithy's prelude](https://smithy.io/2.0/spec/model.html#prelude):
"All Smithy models automatically include a prelude", and its shapes "can be
referenced from within any namespace".
