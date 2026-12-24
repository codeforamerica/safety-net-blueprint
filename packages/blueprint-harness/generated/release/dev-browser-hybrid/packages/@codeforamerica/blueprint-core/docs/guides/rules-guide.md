---
description: "Write a ruleset: its inputs, facts, endpoints and examples."
---

# Rules Guide

A ruleset says how one decision is made, as named facts: values the caller
supplies, and values worked out from them. Each fact names the facts it's
worked out from, so together they make a dependency graph. You declare what
the caller supplies, what the rules compute, and which of those are answers.
The evaluator, the program that runs a ruleset, works out each fact in turn
from whatever data it was given, including incomplete data, and gives each a
state: worked out, still missing inputs, or failed.

This guide is about writing one. For why the model is shaped this way, see
[Rules Contracts](../concepts/rules-contracts.md). The examples are from an
`orders` domain that quotes shipping.

## When a ruleset is the right contract

Use a ruleset when the question is **what is true of this record**: what
shipping costs, whether an order gets a discount, which details are still
needed, whether a decision can be made yet.

Use something else when the question is:

| Question | Contract |
|---|---|
| May this transition happen? | a state machine guard |
| Which rows appear in this view? | a composition `filter:` |
| Has this taken too long? | an SLA definition |

The distinction that matters: a ruleset answers questions about data. It does
not decide what happens next, and it has no notion of elapsed time.

## Anatomy

A rules file is named `DOMAIN-rules.yaml`, such as `orders-rules.yaml`:

```yaml
$schema: "https://contracts.codeforamerica.org/core/schemas/rules-schema.yaml"
domain: orders

rulesets:
  shippingQuote:
    endpoint:
      path: /orders/quote-shipping

    inputs:
      order:
        type: object
        properties:
          subtotal: { type: number }
          weightKg: { type: number }
          destinationCountry: { type: string }

    constants:
      ratePerKg: { value: 1.5 }
      freeShippingOver: { value: 50 }
      homeCountry: { value: US, type: string }

    outputs:
      quote.shipping: { type: number }

    facts:
      - path: isInternational
        expression: order.destinationCountry != constants.homeCountry
      - path: freeShipping
        expression: "!isInternational && order.subtotal > constants.freeShippingOver"
      - path: quote.shipping
        expression: "freeShipping ? 0.0 : order.weightKg * constants.ratePerKg"
```

`inputs` are values the caller supplies. `facts` are computed. `outputs` names
the facts that are answers; the other facts are intermediates, steps on the
way to an answer. The ruleset's [endpoint](#endpoints) returns only its
outputs; `blueprint-evaluate`, which runs a ruleset from the command line
([Examples](#examples)), returns the intermediates too, marked as such.
`constants` are fixed values the facts read, described
[below](#constants-values-no-one-sends).

Declaration order does not matter. A fact may refer to one declared below it;
the evaluator works out each fact after the facts it depends on.

## Inputs: declare data, not conclusions

This is the decision that most affects whether a ruleset is reusable.

An input named `isInternational` means whoever calls the endpoint decides what
"international" means. Two teams calling it will disagree about whether an order
to an overseas territory counts, and nothing in the contract says who is
right. An input named `destinationCountry`, with the derivation written as a
fact, is decided once:

```yaml
inputs:
  order:
    type: object
    properties:
      destinationCountry: { type: string }    # the domain's own field

facts:
  - path: isInternational
    expression: order.destinationCountry != constants.homeCountry
```

The rule of thumb: **if a caller would have to write code to produce an input,
that code belongs in `facts:`.**

Every input must also be able to be absent on its own. Partial evaluation is
the point: a caller supplies what it has, and the response says what is still
needed. An input that is only meaningful alongside three others cannot be
reported as missing on its own.

### Two ways to connect a ruleset to the domain

Declaring `order.destinationCountry` by hand is the simplest option, and the
one to reach for first. It keeps the graph small, because only the fields the
expressions read become inputs. The cost is drift: nothing checks that the
shape you wrote still matches the domain's schema.

**`$ref` the domain's schema** when you want that checked. A ref is followed
when the graph is compiled, down to single field paths and through array
items, so each fact still depends on just the fields it reads:

```yaml
inputs:
  order:
    type: object
    properties:
      items:
        type: array
        items:
          $ref: "./orders-openapi.yaml#/components/schemas/OrderItem"
```

The cost is that every field on the referenced schema becomes an input,
including ones no expression reads, which makes the graph a browser has to
carry larger. Refs to a single field rather than an object avoid that and
still take the type from the domain.

Either way, a rules endpoint evaluates whatever body it's given: it doesn't
read the domain's records itself.

## Constants: values no one sends

A rate, a threshold, a country of origin: values the facts need that aren't
about the record. They go in `constants`, not `inputs`:

```yaml
constants:
  ratePerKg:
    value: 1.5
    description: What each kilogram costs to ship.
  freeShippingOver:
    value: 50
    description: The subtotal above which shipping is free.
  homeCountry:
    value: US
    type: string
  maxParcelKg:
    value: 30
  volumetricDivisor:
    value: 5000
    description: What a parcel's volume in cubic centimeters is divided by for its billable weight.

facts:
  - path: quote.shipping
    expression: "freeShipping ? 0.0 : order.weightKg * constants.ratePerKg"
```

A fact reads one as `constants.NAME`. The caller doesn't send it and can't
replace it, and a result resting on one is complete. An input with a default
works out to the same number but comes back as a `placeholder`, which means
"we assumed this, please confirm": the wrong message for a published rate.

A contract set changes a constant with an
[overlay](overlay-guide.md), such as one targeting
`$.rulesets.shippingQuote.constants.freeShippingOver.value`. Its value is
written into the graph the build compiles from the rules file, and
evaluators read it from there. A
number without a `type` is a double in CEL; declare `type: integer` for one
compared with an integer, such as a count.

## Facts

A fact is a [CEL][cel] expression over inputs and other facts: the same
expression language the blueprint uses in state machine guards, SLA conditions
and metric filters. This guide covers what the blueprint adds to it, not the
language itself; for operators, macros and built-in functions, read the
[CEL language definition][cel-langdef].

Name a fact for what it checks, not for a catalog identifier. Fact names are
what the Explorer's graph view shows, so `freeShipping` reads and `ruleFS02`
does not. Identifiers belong on [annotations](../concepts/contract-metadata.md).

Facts may be declared in any order.

### Functions the blueprint adds

Standard CEL can test every item of a list but can't total one, and business
rules total things all the time. The blueprint adds one function for it,
defined the way [Kubernetes' CEL list library][k8s-cel-lists] defines it:

| Function | Result |
|---|---|
| `list.sum()` | The total of a list of ints, uints or doubles, as the same type. An empty list sums to 0. A list mixing types is an error, not a promotion. |

It composes with CEL's own macros. An order's weight from its items is
`order.items.map(i, i.weightKg * double(i.quantity)).sum()`.

A ruleset that uses an added function can't be evaluated by an engine that has
only standard CEL; see [Decision 4](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md).

### Grouping facts

A ruleset with many outputs can group them with a dot, the way an input's
fields are written: `quote.shipping` is the fact `shipping` in the group
`quote`. The fact keeps its whole path everywhere: another expression refers
to it as `quote.shipping`, the answer names it that way, and an annotation is
keyed `shippingQuote.quote.shipping`. So a consumer reads the group from the
name, whatever the ruleset.

Every name in an expression's scope means one thing, so a fact can't repeat
another, start with an input's name, or be a group too: `quote` and
`quote.shipping` in one ruleset is refused. An overlay that targets a grouped
fact's key quotes it, as JSONPath needs for any key with a dot:
`$.rulesets.shippingQuote.outputs['quote.shipping']`.

### Facts on each item of a list

Some decisions are made once for each item of a list, then about the whole:
what each parcel of an order weighs for billing, then how many parcels are
over the limit. A **list fact** names its items with `as`, and a fact whose
path is `LIST[].NAME` is computed once for each item:

```yaml
facts:
  - path: parcels
    as: parcel
    expression: order.parcels
  - path: parcels[].billableKg
    expression: "parcel.weightKg > parcel.volumeCm3 / constants.volumetricDivisor ? parcel.weightKg : parcel.volumeCm3 / constants.volumetricDivisor"
  - path: parcels[].overweight
    expression: parcel.billableKg > constants.maxParcelKg
  - path: overweightCount
    expression: size(parcels.filter(p, p.overweight))
```

Inside a fact on the items, the item is read by its `as` name: `parcel.weightKg`
is a field the caller sent, and `parcel.billableKg` is another fact on the item.
Outside, the list is read with a macro, and each item carries its facts as
fields: `parcels.filter(p, p.overweight)`.

Lists nest. A list fact on the items has its own `as`, and a fact inside it
reads both items by name:

```yaml
  - path: parcels[].contents
    as: item
    expression: parcel.items
  - path: parcels[].contents[].shareOfWeight
    expression: item.weightKg / parcel.weightKg
```

A fact on the items can be an output. Its value has one entry per item, in
the list's order, with `null` for an item that is unresolved, and one list per
outer item when it is nested. Its `missing` names what those items need, at
their position in what the caller sent, such as `$.order.parcels[1].weightKg`,
so a form knows which parcel to ask about. When the list fact builds new items
rather than keeping the caller's, as `order.parcels.map(p, {"kg": p.weightKg})`
does, there is no such position, and an item is named in the list fact:
`parcels[0].kg`.

An `as` name can't be an input, a fact, `constants`, or an enclosing list's
`as`, and a fact on the items can't take the name of a field the items
already have, so `parcel.weightKg` always means one thing.

## Types

Two things about a declared type change the answers a ruleset gives.

**`integer` means integer arithmetic.** Division truncates: a quantity of 7
divided by 4 is 1, not 1.75. That is CEL's behavior for two integers and what
the declaration asks for, but in a price calculation it is a business choice.
A fact that wants real division converts explicitly: `double(x) / 4.0`.

**Prefer `format: date` over `date-time`** unless a rule really depends on
the time of day. Dates compare and subtract cleanly; instants carry time zone
rules a decision rarely wants. Time of day belongs in SLA definitions and
state machine transitions, which is where the blueprint already puts it.

A date input reaches expressions as a timestamp, so there is no conversion
to write: `order.placedOn.getFullYear()` works on an input declared
`format: date`, and a bare date is read at UTC midnight:

```yaml
- path: placedThisYear
  expression: "order.placedOn.getFullYear() == 2026"
```

Calling `timestamp()` on an input is unnecessary but harmless.

Two consequences of that are worth knowing before writing a date rule.
The [timestamp accessors][cel-datetime] are CEL's, not ours, and mostly count
from zero: `getMonth() == 3` is April, and `getDayOfMonth()` is a day behind
`getDate()`. Nothing reports either as wrong, so check the spec rather than
assume.

The other is ours: because a bare date is read at UTC midnight, passing a
time zone moves it. `getDate('America/Denver')` on `1989-03-13` returns `12`.
Leave the zone off when the stored date is what the rule means, as it usually
is for a date of birth or an order date, and pass it only when the rule
really turns on a local calendar date.

For money, `number` is evaluated in binary floating point, so `0.1 + 0.2` is
not exactly `0.3`. That only changes an answer on exact-equality comparisons
and long chains of sums, not on threshold tests. Where exactness matters,
declare integer cents.

## Endpoints

Every ruleset is evaluated at a POST endpoint under its domain's address, at
the path it declares:

```yaml
endpoint:
  path: /orders/quote-shipping   # POST ${ORDERS_URL}/orders/quote-shipping
```

The endpoint is required, and there is no default path and no way to have
none. A ruleset defined in the blueprint is reachable through its API, the same
as a resource or a state machine action. To evaluate a ruleset without the
blueprint's APIs, give the graph the build compiles for it to the
[rules engine](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/README.md),
`@codeforamerica/blueprint-rules-engine`.

The path is one or more segments with no trailing slash, takes no parameters,
and must not be a route anything else in the set already has. Validation
refuses a path another ruleset, composition, action or OpenAPI operation
claims.

Path parameters are not allowed because nothing binds a path segment to the
ruleset's inputs: a parameter would be accepted and ignored, and the path
would suggest the endpoint looks up a record when it doesn't. A ruleset is
evaluated against the inputs in the request body, so identifiers go there
with everything else.

The build documents the endpoints in an OpenAPI document beside the rules
file, `orders-rules-openapi.yaml` beside `orders-rules.yaml`, with the
domain's server, `${ORDERS_URL}`. The API reference and the client generators
read it like any other API. A rules file is not merged into its domain's
OpenAPI document, so a domain can have any number of documents, and a rules
file needs none.

The response is the ruleset's outputs only, keyed by output name, each with
its state and what that state carries: `value` when complete or a
placeholder, `missing` when inputs are absent, `message` on an error. A result
is read by name, such as `#/quote.shipping/value`, and the generated response
schema types each output's `value` as the ruleset declares it. For the
shipping quote, with the parcel facts from
[Facts on each item of a list](#facts-on-each-item-of-a-list) among its
outputs:

```yaml
outputs:
  quote.shipping: { type: number }
  overweightCount: { type: integer }
  parcels[].billableKg: { type: number }
```

and one parcel's weight not yet known, the response is:

```json
{
  "quote.shipping":       { "state": "complete", "value": 0 },
  "overweightCount":      { "state": "missing", "value": null, "missing": ["$.order.parcels[1].weightKg"] },
  "parcels[].billableKg": { "state": "missing", "value": [40, null], "missing": ["$.order.parcels[1].weightKg"] }
}
```

## Rulesets that flag records

A ruleset can **flag records** a person should look into: an order item with
no weight listed, an order below the minimum. Each flag is an output that
returns the ids of the records it flags, empty when it flags none, rather
than true or false. Use `filter` where a yes-or-no fact would use `exists`. A
flag about the whole order returns the order's id, taken as an input. The
output says what its ids are with `x-relationship`, as any id field does, and
validation checks the resource exists.

```yaml
rulesets:
  orderFlags:
    endpoint:
      path: /orders/evaluate-flags
    inputs:
      orderId: { type: string }
      order:
        type: object
        properties:
          subtotal: { type: number }
          items:
            type: array
            items:
              type: object
              properties:
                id: { type: string }
                weightKg: { type: number }
    constants:
      minimumOrder: { value: 10 }
    outputs:
      itemsWithoutWeight:
        type: array
        items: { type: string, x-relationship: { resource: OrderItem } }
      belowMinimum:
        type: array
        items: { type: string, x-relationship: { resource: Order } }
    facts:
      - path: itemsWithoutWeight
        expression: "order.items.filter(i, !has(i.weightKg)).map(i, i.id)"
      - path: belowMinimum
        expression: "order.subtotal < constants.minimumOrder ? [orderId] : []"
```

A flag may also carry what the ruleset worked out for each record it flags,
such as an item's weight calculated from its size, as a list of objects
rather than of ids:

```yaml
    outputs:
      weightToCorrect:
        type: array
        items:
          type: object
          properties:
            id: { type: string, x-relationship: { resource: OrderItem } }
            weightKg: { type: number }
```

A state machine can turn each into a suggestion to change that record to that
value. A suggestion is a record, from the
[decision-support package](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md),
that puts something in front of a person to accept or dismiss.

The ruleset only flags. It knows nothing about who looks at the records or how,
so a screen, a report or another service can use the same flags.

**Each flag has a category**, the kind of thing a suggestion points out. The
decision-support package declares the `suggestion-categories` registry with
no entries, and a set adds its own in a registry file of its own, such as
`orders-registry-suggestion-categories.yaml`. Each entry's description is
what a person reads when the flag is put in front of them, and its
`subjectType` the kind of record it's about, as the package's
`suggestion-subjects` registry names it
([Category](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md#category)):

```yaml
$schema: https://contracts.codeforamerica.org/decision-support/schemas/suggestion-categories-schema.yaml
domain: decision-support
type: suggestion-categories

entries:
  item-without-weight:
    description: An item has no weight listed. Weigh it, or ask the seller.
    subjectType: order_item
  order-below-minimum:
    description: The order is below the minimum. Ask whether the customer wants to add to it.
    subjectType: order
```

Keep category ids stable: a suggestion a person dismissed is matched by its
category, so renaming one brings back everything dismissed under the old name.
A flag can be renamed freely.

How a state machine evaluates the ruleset and turns each flagged record into a
suggestion is in [Decision Support](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md#from-flags-to-suggestions).

## Examples

A `DOMAIN-rules-examples.yaml` beside the rules file gives worked input sets:

```yaml
$schema: "https://contracts.codeforamerica.org/core/schemas/rules-examples-schema.yaml"
domain: orders

rulesets:
  shippingQuote:
    examples:
      - description: A domestic order over the free-shipping line
        inputs:
          order:
            subtotal: 80
            weightKg: 2
            destinationCountry: US
```

`blueprint-evaluate` runs a ruleset's examples against the graph the build
compiles for it, `DOMAIN-RULESET-graph.yaml`, which is how a ruleset gets
tried without writing code. Build first, then evaluate:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-evaluate --spec=build/orders-shippingQuote-graph.yaml \
                       --examples=build/orders-rules-examples.yaml
```

It prints one result per example, every fact with its state, and exits 1 naming any fact that came back
as an error. Examples carry inputs only. Expected results are pinned in the rules
engine's [conformance corpus](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tests/conformance/cases.json):
graphs, inputs, and the results any engine that evaluates a graph must give.
A second set of expectations would drift from it.

Examples may be partial. One that leaves an input out shows what the
ruleset reports as missing, which is usually the more interesting case.

## What validation checks

`blueprint-validate` reports cycles, facts that are never used and not declared
as outputs, CEL expressions that do not parse, and names that would mean two
things: a fact
declared twice, a fact starting with an input's name, a path that's both a
fact and a group, an input named `constants` alongside a `constants` block, an
`as` name already in use, and a fact on the items named like a field they
have. It also refuses a fact on the items of something that isn't a list
fact. It does not check that an expression computes the right answer: that is
what examples and the conformance corpus are for.

[cel-datetime]: https://github.com/google/cel-spec/blob/master/doc/langdef.md#datetime-functions
[cel]: https://cel.dev/
[cel-langdef]: https://github.com/google/cel-spec/blob/master/doc/langdef.md
[k8s-cel-lists]: https://kubernetes.io/docs/reference/using-api/cel/#kubernetes-list-library
