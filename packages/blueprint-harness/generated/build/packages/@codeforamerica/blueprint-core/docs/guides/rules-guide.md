---
description: "Write a ruleset: its inputs, facts, endpoints and examples."
---

# Rules Guide

A ruleset works like a spreadsheet for one decision, such as what shipping
costs for an order: named values, called facts, each a formula over the
values the caller supplies and other facts. The facts together make a
dependency graph. The evaluator, the program that runs a ruleset, works out
each fact from whatever data it was given, incomplete data included, and
gives each a state: worked out, still missing inputs, or failed. So a form
can send what it has and learn what's still needed, and every caller gets the
same answer from the published contract instead of reimplementing the
decision in its own code. For why the model is shaped this way, see
[Rules Contracts](../concepts/rules-contracts.md).

Use a ruleset when the question is what is true of a record: what shipping
costs, whether an order gets a discount, which details are still needed,
whether a decision can be made yet. A ruleset answers questions about data.
It doesn't decide what happens next, and it has no notion of elapsed time:

| Question | Contract |
|---|---|
| May this transition happen? | a state machine guard |
| Which rows appear in this view? | a composition `filter:` |
| Has this taken too long? | an SLA definition |

## Write a ruleset

1. Create `DOMAIN-rules.yaml` beside the domain's other contracts:

   ```yaml
   # contracts/orders-rules.yaml
   $schema: "https://contracts.codeforamerica.org/core/schemas/rules-schema.yaml"
   domain: orders

   rulesets:
     shippingQuote:
       endpoint:
         path: /orders/quote-shipping   # where it's evaluated; see Endpoints

       inputs:                          # what the caller supplies
         order:
           type: object
           properties:
             subtotal: { type: number }
             weightKg: { type: number }
             destinationCountry: { type: string }

       constants:                       # fixed values the facts read; see Add a constant
         ratePerKg: { value: 1.5 }
         freeShippingOver: { value: 50 }
         homeCountry: { value: US, type: string }

       outputs:                         # the facts that are answers; the others are intermediates
         quote.shipping: { type: number }

       facts:                           # computed, in any order: each is worked out after the facts it reads
         - path: isInternational
           expression: order.destinationCountry != constants.homeCountry
         - path: freeShipping
           expression: "!isInternational && order.subtotal > constants.freeShippingOver"
         - path: quote.shipping
           expression: "freeShipping ? 0.0 : order.weightKg * constants.ratePerKg"
   ```

1. Create `DOMAIN-rules-examples.yaml` beside it, with worked inputs. An
   example may leave inputs out, which shows what the ruleset reports as
   missing, usually the more useful case:

   ```yaml
   # contracts/orders-rules-examples.yaml
   $schema: "https://contracts.codeforamerica.org/core/schemas/rules-examples-schema.yaml"
   domain: orders

   rulesets:
     shippingQuote:
       examples:
         - description: A domestic order over the free-shipping line
           inputs:                      # inputs only, no expected results
             order:
               subtotal: 80
               weightKg: 2
               destinationCountry: US
   ```

1. Build your project, then run the examples against the graph the build
   compiles for the ruleset, `DOMAIN-RULESET-graph.yaml`, to try the ruleset
   without writing code:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   npx blueprint-evaluate --spec=build/orders-shippingQuote-graph.yaml \
                          --examples=build/orders-rules-examples.yaml
   ```

   It prints one result per example, every fact with its state, the
   intermediates marked as such, and exits 1 naming any fact that came back
   as an error.

Examples carry inputs only. Expected results are pinned in the rules engine's
[conformance corpus](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tests/conformance/cases.json):
graphs, inputs, and the results any engine that evaluates a graph must give.
A second set of expectations would drift from it.

## Declare inputs

Declare data, not conclusions: this decides whether a ruleset is reusable. An
input named `isInternational` lets each caller decide what "international"
means, and two teams will disagree about an order to an overseas territory.
If a caller would have to write code to produce an input, that code belongs
in `facts`:

```yaml
inputs:
  order:
    type: object
    properties:
      destinationCountry: { type: string }   # the domain's own field

facts:
  - path: isInternational                    # decided once, in the contract
    expression: order.destinationCountry != constants.homeCountry
```

Every input must be able to be absent on its own, since a caller supplies
what it has and the response says what's still needed. An input that only
means something alongside three others can't be reported as missing alone.

Connect inputs to the domain in one of two ways:

```yaml
inputs:
  order:
    type: object
    properties:
      # By hand, as above: reach for this first. Only the fields expressions
      # read become inputs, so the graph stays small, but nothing checks the
      # shape still matches the domain's schema.
      destinationCountry: { type: string }

      # A $ref to the domain's schema, when you want that checked. It's
      # followed when the graph is compiled, down to single fields and through
      # array items, so each fact still depends on just the fields it reads.
      # Every field of the schema becomes an input, though, read or not, which
      # makes the graph a browser carries larger; a $ref to a single field
      # avoids that and still takes its type from the domain.
      items:
        type: array
        items:
          $ref: "./orders-openapi.yaml#/components/schemas/OrderItem"
```

Either way, a rules endpoint evaluates the body it's given. It doesn't read
the domain's records itself.

## Add a constant

A rate, a threshold or a country of origin is a value the facts need that
isn't about the record. Put it in `constants`, not `inputs`:

```yaml
constants:
  ratePerKg:
    value: 1.5
    description: What each kilogram costs to ship.
  freeShippingOver:
    value: 50
    description: The subtotal above which shipping is free.
  volumetricDivisor:
    value: 5000
    description: What a parcel's volume in cubic centimeters is divided by for its billable weight.
  maxParcelKg:
    value: 30          # a number without a type is a double in CEL;
                       # declare type: integer for one compared with an integer, such as a count
  homeCountry:
    value: US
    type: string

facts:
  - path: quote.shipping
    expression: "freeShipping ? 0.0 : order.weightKg * constants.ratePerKg"   # read as constants.NAME
```

The caller doesn't send a constant and can't replace it, and a result resting
on one is complete. An input with a default works out to the same number but
comes back as a `placeholder`, which means "we assumed this, please confirm":
the wrong message for a published rate. The build writes each constant's
value into the graph it compiles, and evaluators read it from there. A
contract set changes one with an [overlay](overlay-guide.md):

```yaml
- target: $.rulesets.shippingQuote.constants.freeShippingOver.value
  description: Free shipping over 75
  update: 75
```

## Facts

A fact is a [CEL][cel] expression over inputs and other facts, the same
expression language the blueprint uses in state machine guards, SLA
conditions and metric filters. For CEL's operators, macros and built-in
functions, read the [CEL language definition][cel-langdef].

Name a fact for what it checks, not for a catalog identifier: the Explorer's
graph view shows fact names, so `freeShipping` reads and `ruleFS02` doesn't.
Identifiers belong on [annotations](../concepts/contract-metadata.md).

### Functions the blueprint adds

Standard CEL can test every item of a list but can't total one. The
blueprint adds one function for it, defined the way
[Kubernetes' CEL list library][k8s-cel-lists] defines it:

| Function | Result |
|---|---|
| `list.sum()` | The total of a list of ints, uints or doubles, as the same type. An empty list sums to 0. A list mixing types is an error, not a promotion. |

```yaml
- path: totalKg   # with CEL's own macros: an order's weight from its items
  expression: order.items.map(i, i.weightKg * double(i.quantity)).sum()
```

An engine with only standard CEL can't evaluate a ruleset that uses an added
function; see
[Decision 4](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md).

### Group facts

A dot groups facts, the way an input's fields are written: `quote.shipping`
is the fact `shipping` in the group `quote`, so a consumer reads the group
from the name, whatever the ruleset.

```yaml
outputs:
  quote.shipping: { type: number }   # the whole path everywhere: another expression reads it as
                                     # quote.shipping, the answer names it that way, and an
                                     # annotation is keyed shippingQuote.quote.shipping
```

Every name in an expression's scope means one thing, so a fact can't repeat
another, start with an input's name, or be a group too: `quote` and
`quote.shipping` in one ruleset is refused. An overlay quotes a grouped
fact's key, as JSONPath needs for any key with a dot:
`$.rulesets.shippingQuote.outputs['quote.shipping']`.

### Facts on each item of a list

Some decisions are made once for each item of a list, then about the whole:
what each parcel weighs for billing, then how many parcels are over the
limit. A list fact names its items with `as`, and a fact whose path is
`LIST[].NAME` is computed once for each item:

```yaml
facts:
  - path: parcels                  # a list fact
    as: parcel                     # what a fact on its items calls each one
    expression: order.parcels
  - path: parcels[].billableKg     # once per parcel; parcel.weightKg is a field the caller sent
    expression: "parcel.weightKg > parcel.volumeCm3 / constants.volumetricDivisor ? parcel.weightKg : parcel.volumeCm3 / constants.volumetricDivisor"
  - path: parcels[].overweight     # parcel.billableKg is another fact on the item
    expression: parcel.billableKg > constants.maxParcelKg
  - path: overweightCount          # outside, read the list with a macro; each item carries its facts as fields
    expression: size(parcels.filter(p, p.overweight))

  # Lists nest: a list fact on the items has its own as, and a fact inside it
  # reads both items by name
  - path: parcels[].contents
    as: item
    expression: parcel.items
  - path: parcels[].contents[].shareOfWeight
    expression: item.weightKg / parcel.weightKg
```

A fact on the items can be an output. Its value has one entry per item, in
the list's order, with `null` for an item that is unresolved, and one list
per outer item when nested. Its `missing` names what those items need at
their position in what the caller sent, such as `$.order.parcels[1].weightKg`,
so a form can ask about the right parcel. When the list fact builds new
items rather than keeping the caller's, as
`order.parcels.map(p, {"kg": p.weightKg})` does, there's no such position,
and an item is named in the list fact: `parcels[0].kg`.

An `as` name can't be an input, a fact, `constants`, or an enclosing list's
`as`, and a fact on the items can't take the name of a field the items
already have, so `parcel.weightKg` always means one thing.

## Types

Two things about a declared type change the answers a ruleset gives:

```yaml
inputs:
  quantity:
    type: integer   # integer arithmetic: 7 / 4 is 1, not 1.75, as CEL does for two integers.
                    # In a price that's a business choice; for real division, double(quantity) / 4.0
  placedOn:
    type: string
    format: date    # prefer date to date-time unless a rule depends on the time of day: dates
                    # compare and subtract cleanly; instants carry time zone rules a decision
                    # rarely wants. Time of day belongs in SLA definitions and state machine transitions

facts:
  - path: placedThisYear   # a date reaches expressions as a timestamp, read at UTC midnight,
                           # so there's nothing to convert (timestamp() is harmless)
    expression: "placedOn.getFullYear() == 2026"
```

Two consequences matter before writing a date rule. The
[timestamp accessors][cel-datetime] are CEL's and mostly count from zero:
`getMonth() == 3` is April, and `getDayOfMonth()` is a day behind
`getDate()`. Nothing reports either as wrong, so check the spec. And since a
bare date is read at UTC midnight, passing a time zone moves it:
`getDate('America/Denver')` on `1989-03-13` returns `12`. Leave the zone off
when the stored date is what the rule means, as for a date of birth or an
order date, and pass it only when the rule turns on a local calendar date.

For money, `number` is binary floating point, so `0.1 + 0.2` isn't exactly
`0.3`. That changes an answer only on exact-equality comparisons and long
chains of sums, not on threshold tests. Where exactness matters, declare
integer cents.

## Endpoints

Every ruleset is evaluated at a POST endpoint under its domain's address. A
ruleset in the blueprint is reachable through its API, the same as a
resource or a state machine action:

```yaml
endpoint:                        # required: no default path, and no way to have none
  path: /orders/quote-shipping   # POST ${ORDERS_URL}/orders/quote-shipping
  # One or more segments, no trailing slash, no parameters. Validation refuses
  # a route another ruleset, composition, action or OpenAPI operation has.
  # Nothing binds a path segment to the inputs, so a parameter would be
  # accepted and ignored, and suggest a record lookup that doesn't happen:
  # identifiers go in the request body with everything else.
```

The build documents the endpoints in an OpenAPI document beside the rules
file, `orders-rules-openapi.yaml`, with the domain's server, `${ORDERS_URL}`;
the API reference and the client generators read it like any other API. A
rules file isn't merged into its domain's OpenAPI document, so a domain can
have any number of documents, and a rules file needs none. To evaluate a
ruleset without the blueprint's APIs, give its graph to the
[rules engine](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/README.md),
`@codeforamerica/blueprint-rules-engine`.

The response is the outputs only, keyed by name, each with its state and
what that carries: `value` when complete or a placeholder, `missing` when
inputs are absent, `message` on an error. A result is read by name, such as
`#/quote.shipping/value`, and the response schema types each `value` as the
ruleset declares it. With these outputs and one parcel's weight not yet
known:

```yaml
outputs:
  quote.shipping: { type: number }
  overweightCount: { type: integer }
  parcels[].billableKg: { type: number }
```

```json
{
  "quote.shipping":       { "state": "complete", "value": 0 },
  "overweightCount":      { "state": "missing", "value": null, "missing": ["$.order.parcels[1].weightKg"] },
  "parcels[].billableKg": { "state": "missing", "value": [40, null], "missing": ["$.order.parcels[1].weightKg"] }
}
```

## Rulesets that flag records

A ruleset can flag records a person should look into, such as an order item
with no weight listed or an order below the minimum. The ruleset only flags:
it says nothing about who looks at the records or how, so a screen, a
report or another service can use the same flags.

1. Add an output for each flag that returns the ids of the records it flags:

   ```yaml
   rulesets:
     orderFlags:
       endpoint:
         path: /orders/evaluate-flags
       inputs:
         orderId: { type: string }      # a flag about the whole order returns the order's id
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
         itemsWithoutWeight:            # ids, empty when it flags none, not true or false
           type: array
           items: { type: string, x-relationship: { resource: OrderItem } }   # validation checks the resource exists
         belowMinimum:
           type: array
           items: { type: string, x-relationship: { resource: Order } }
       facts:
         - path: itemsWithoutWeight     # filter where a yes-or-no fact would use exists
           expression: "order.items.filter(i, !has(i.weightKg)).map(i, i.id)"
         - path: belowMinimum
           expression: "order.subtotal < constants.minimumOrder ? [orderId] : []"
   ```

   A flag may also carry what the ruleset worked out for each record, such
   as an item's weight calculated from its size, as a list of objects. A
   state machine can turn each into a suggestion to change that record to
   that value:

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

1. Give each flag a category, the kind of thing a suggestion points out, in a
   registry file of your own. A suggestion is a record from the
   [decision-support package](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md)
   that puts something in front of a person to accept or dismiss; the package
   declares the `suggestion-categories` registry with no entries
   ([Category](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md#category)):

   ```yaml
   # contracts/orders-registry-suggestion-categories.yaml
   $schema: https://contracts.codeforamerica.org/decision-support/schemas/suggestion-categories-schema.yaml
   domain: decision-support
   type: suggestion-categories

   entries:
     item-without-weight:   # keep ids stable: a dismissed suggestion is matched by its category, so a
                            # rename brings back everything dismissed under the old one. A flag can be renamed freely
       description: An item has no weight listed. Weigh it, or ask the seller.   # what a person reads
       subjectType: order_item   # the kind of record, as the package's suggestion-subjects registry names it
     order-below-minimum:
       description: The order is below the minimum. Ask whether the customer wants to add to it.
       subjectType: order
   ```

1. Build your project.

How a state machine evaluates the ruleset and turns each flagged record into
a suggestion is in
[Decision Support](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/docs/decision-support.md#from-flags-to-suggestions).

## What validation checks

`blueprint-validate`, and the build, report:

- cycles
- facts that are never used and not declared as outputs
- CEL expressions that don't parse
- names that would mean two things: a fact declared twice, a fact starting
  with an input's name, a path that's both a fact and a group, an input named
  `constants` alongside a `constants` block, an `as` name already in use, and
  a fact on the items named like a field they have
- a fact on the items of something that isn't a list fact

It doesn't check that an expression computes the right answer: that's what
examples and the conformance corpus are for.

## References

- [CEL][cel] and its [language definition][cel-langdef]: the expression
  language of facts
- [Kubernetes' CEL list library][k8s-cel-lists]: the definition `sum()`
  follows

[cel-datetime]: https://github.com/google/cel-spec/blob/master/doc/langdef.md#datetime-functions
[cel]: https://cel.dev/
[cel-langdef]: https://github.com/google/cel-spec/blob/master/doc/langdef.md
[k8s-cel-lists]: https://kubernetes.io/docs/reference/using-api/cel/#kubernetes-list-library
