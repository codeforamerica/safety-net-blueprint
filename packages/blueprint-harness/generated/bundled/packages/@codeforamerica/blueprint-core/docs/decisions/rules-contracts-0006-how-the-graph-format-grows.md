---
description: "A graph declares its format edition as `major.minor`; the format grows by adding, and an engine refuses an edition it doesn't know"
status: accepted
---

# How the graph format grows

## Context and Problem Statement

The compiled graph is the interface other engines implement ([Decision 4](rules-contracts-0004-reference-implementation-not-a-mandated-engine.md)), and it will keep gaining what rules need — per-item facts first, more of FactGraph's capabilities after. Each addition must not break a graph or an engine that already works, and an engine given a graph it can't fully evaluate must say so instead of answering wrongly. What is being chosen is how a graph says what it needs.

## Decision Drivers

- An engine that ignores what it doesn't recognize answers wrongly without saying so: a per-item fact it skips leaves every fact reading it unresolved, and a field whose meaning it doesn't know is evaluated as if absent.
- A graph that declares the newest edition whatever it uses would make every older engine refuse every graph after each addition, including graphs that use nothing new.
- An added CEL function already declares itself: the expression names it, and an engine without it refuses the graph ([Decision 4](rules-contracts-0004-reference-implementation-not-a-mandated-engine.md)). Fields need the same guarantee, and have no expression to carry it.

## Considered Options

- **(A)** No version: engines ignore fields they don't know
- **(B)** ✓ Each graph declares `formatVersion` as `major.minor`, set by the compiler from what the graph uses
- **(C)** A full `major.minor.patch` version, as for packages

## Decision Outcome

Chosen option: B.

The compiler writes the lowest edition that holds what the graph uses: `1.0` for the format before per-item facts, `1.1` for a graph with them. A graph with no `formatVersion` is `1.0`. An engine runs every edition of its major up to the one it knows and refuses a later minor or another major, naming both editions. A patch number is left out because a format has no fix that changes nothing an engine sees. The graph schema in `blueprint-core` documents each edition.

The format grows by three rules:

1. **New behavior comes as a CEL function** where it can, under [Decision 4](rules-contracts-0004-reference-implementation-not-a-mandated-engine.md): the expression declares the dependency.
2. **Only optional fields are added, and nothing already in the format changes meaning.** A graph that uses an added field raises the minor edition. Changing what an existing field means would be a new major edition.
3. **Metadata goes in annotations**, not the graph. Questions, citations and display text change nothing an engine computes.

| Edition | Adds |
|---|---|
| 1.0 | The format as first defined |
| 1.1 | Per-item facts: `as` on a list fact, and facts keyed `<list>[].<name>` |

## More Information

From [rules-contracts](../concepts/rules-contracts.md).
