---
description: "What validation checks in a contract set, and every rule it reports: what each means and how to fix it."
---

# Validation

Validation checks a whole [contract set](../guides/contract-sets.md) at once:
each contract against its schema, and the contracts against each other, such as
a state machine naming a field its resource has. It runs when the set is built
(`blueprint-build`), when the build is released for an environment
(`blueprint-release`), and when you run `blueprint-validate` on a build or a
release. For how to run it, see the CLI's
[Validation guide](../../../blueprint-cli/docs/validation.md). In code, it's
`validate(docs)`; see the [JavaScript API](../guides/javascript-api.md).

It checks the set as built, not the contracts as written: the build has
applied the set's [overlays](../guides/overlay-guide.md), brought in the
framework's files and the files of the contract packages the set uses, and
added what the contracts generate. So a finding can be about a file you didn't
write, such as an event document the build generated from your API.

## Reading a finding

Each finding has a rule, a severity, a message and a place:

```
  ✗ …/tickets-metrics.yaml
      error   unknown-metric-dimension (at /metrics/0/dimensions/1): Metric m lists dimension "region", …
```

- The **rule** is the id in the tables below. Find it here to see what it
  means and how to fix it.
- The **severity** is `error` or `warning`. An error fails validation:
  `blueprint-validate` exits 1, and a build or release with an error writes
  nothing. A warning is reported and doesn't fail anything.
- The **place** is the document's path, then a JSON Pointer into it, shown
  after the rule as `(at /metrics/0/dimensions/1)`.

A rule with a package's name before it, such as
`@your-org/tickets/duplicate-label`, comes from that package's own validator,
not the framework's: see its package's docs. To add checks of your own, see
[Contract Types](../guides/contract-types.md#checks-across-contracts).

## What it checks

- **Schemas.** Every contract matches its schema: an OpenAPI document the
  OpenAPI 3.1 schema, any other contract the schema its `$schema` names, and
  every `x-` extension its definition in the framework's
  [`defs/extensions.yaml`](../../base-contracts/defs/extensions.yaml).
- **References.** Every `$ref` and every `x-relationship.resource` names
  something that's there.
- **API conventions.** The [conventions](../conventions/README.md) for APIs,
  such as a list's paging and a create answering `201`.
- **Across contracts.** State machines, rules, events, compositions,
  annotations, SLA types, metrics and scenarios against the APIs and schemas
  they name.
- **Packages.** A package's settings, the files it publishes, and its
  validators.

Every contract type is either checked or reported as having no check
(`no-validator`), so a type nothing checks shows up instead of passing.

Why validation is one pass over the whole set, rather than separate tools, is
in the CLI's decision record
[One validation pass](../../../blueprint-cli/docs/decisions/contracts-pipeline-0003-one-validation-pass.md).

## Rules

### Schemas and files

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `schema-conformance` | error | The contract doesn't match its schema. The message gives the place and what's wrong. | Change the contract to match the schema named in the message. |
| `schema-conformance-unchecked` | warning | The contract couldn't be checked against its schema, usually because the schema's own refs don't resolve. | Check that the schema the contract's `$schema` names is in the set and that its refs resolve. |
| `extension-shape` | error | An `x-` extension holds a value its definition in `defs/extensions.yaml` doesn't allow. | Write the value in the shape the definition gives; see [Extensions](../conventions/extensions.md). |
| `extension-misplaced` | error | An extension is written where nothing reads it, such as `x-status` at the document root instead of under `info`. | Move it to the place the message names. |
| `extends-unsupported` | error | A package's schema extends a framework schema other than the registry's or config's. | Write a schema of its own instead; its contracts are type `custom`. |
| `unrecognized-contract-type` | error | A file has no `$schema` and no file name suffix that says what it is. | Add a `$schema`, give it a recognized suffix, or move it out of the contracts. |
| `no-validator` | error | A contract type has no checks at all. This is a bug in the framework. | Report it. |
| `unreadable-model` | error | An OpenAPI document or state machine can't be read as one, so nothing can use it. | Fix the schema errors reported on the same file. |
| `duplicate-url` | error | Two files have the same URL, such as two schemas with the same `$id`, so a `$ref` to it could mean either. | Give one a different `$id`. |
| `schema-title-missing` | warning | A named schema in a `$defs` block has no `title`, so code generators and docs can't name its type. One that is only a `$ref` is skipped. | Add `title`, equal to its key. See [Naming](../conventions/naming.md#schema-titles). |
| `version-removed` | error | The contract has a `version:`, which is no longer read. | Remove it: `$schema` says which schema the contract follows. |
| `nullable-keyword` | error | The schema uses `nullable`, which OpenAPI 3.1 removed. | Write `type: [string, "null"]`, or for a `$ref`, `anyOf: [{ $ref: … }, { type: "null" }]`. |
| `x-environments-ignored` | warning | `x-environments` is ignored: the node is kept in every environment. | Write what differs in an environment in its overlay, and remove the marker. |
| `x-visibility-ignored` | warning | `x-visibility` is ignored. | Remove it. Who may call an API or operation is its `security`. |
| `x-events-ignored` | warning | `x-events` on an API is ignored: the build generates the events an API sends. | Remove it. Declare a machine's events under its `emits:`. |

### Domains

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `missing-domain` | error | A contract of a type that belongs to a domain doesn't say which. | Add `info.x-domain` to an OpenAPI, AsyncAPI or Arazzo document, or a top-level `domain` to any other. |
| `undefined-domain` | error | A contract names a domain that no OpenAPI, AsyncAPI or rules document defines, usually a typo. | Fix the name, or define the domain. |
| `invalid-api-name` | error | A contract other than an OpenAPI or AsyncAPI document has `info.x-api`. | Remove it. Only an API's documents belong to an API. |
| `duplicate-resource` | error | Two documents in one domain serve a resource of the same name. | Rename one, or serve it from one document. |
| `duplicate-route` | error | Two operations, or an operation and a generated endpoint, claim the same method and path. Paths differing only in a parameter's name are the same route. | Change one path, or remove one. |
| `duplicate-operation-id` | error | Two documents declare the same `operationId`, which must be unique in the set. | Give each operation its own. |
| `operation-id-repeated` | error | One document declares the same `operationId` on more than one operation. | Give each operation its own. |
| `duplicate-sla-type`, `duplicate-metric`, `duplicate-ruleset`, `duplicate-registry-entry` | error | A domain defines the same SLA type, metric, ruleset or registry entry id more than once, across its files. | Give each its own id, or remove the copy. |

### References and relationships

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `unresolved-fragment-ref` | error | A `$ref` such as `#/components/schemas/Ticket` names nothing in its own document. | Fix the pointer, or add what it names. |
| `unresolved-external-ref` | error | A `$ref` to another file or a URL names no document in the set. A path missing a folder is an error, not a reference that does nothing. | Fix the path or URL, or add the file to the set. |
| `unresolved-relationship-resource` | error | `x-relationship.resource` names no schema, so the field stays a plain id nothing can follow. | Use the schema's name in PascalCase; name another domain's with `domain` beside it. |
| `fk-x-relationship-required` | error | A field named `…Id` holding a uuid has no `x-relationship`. | Add `x-relationship: { resource: Name }`, or `resource: External` for something outside the set, or `resource: Polymorphic` beside a `…Type` field. |
| `id-without-relationship` | error | The same check in every contract, not only an API's components: a `…Id` uuid field with no `x-relationship`. Fields that are `readOnly` or `x-derived` are set by the server, so they're skipped. | As for `fk-x-relationship-required`. |
| `fk-x-relationship-missing-domain` | warning | `x-relationship.resource` names a resource this API's domain doesn't define, and gives no `domain`. | If it's another domain's, add `domain:`. |
| `fk-on-delete-unknown` | error | `onDelete` is something other than `cascade`, or is on a field naming `External`. | Use `cascade`, or leave it out to refuse deleting a record this one names. |
| `root-x-relationship-not-external` | error | The document's root `x-relationship` has a type other than `external`. | At the root, use only `{ type: external }`, for an API answered outside the contracts. |
| `polymorphic-type-field` | error | A `Polymorphic` id field doesn't name the field beside it that holds its type. | Set `x-relationship.discriminator.propertyName` to that field. |
| `polymorphic-type-no-values` | error, or warning when the field isn't required | The type field of a `Polymorphic` id has no enum values, so no type can be given. | Add the values with an overlay, and map each in `discriminator.mapping`. |
| `polymorphic-mapping` | error | A `discriminator.mapping` entry isn't a resource or `External`. | Map it to `{ resource, domain }` or `External`. |
| `polymorphic-type-names-nothing` | error | A type value maps to a resource that doesn't exist in the domain named. | Fix the mapping, or map it to `External`. |

### APIs

See [Resources](../conventions/resources.md), [HTTP](../conventions/http.md)
and [Security](../conventions/security.md) for the conventions behind these.

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `list-endpoint-search-param` | error | A list operation has no `q` parameter. | Add `$ref` to the framework's `SearchQueryParam`. |
| `list-endpoint-limit-param` | error | A list operation has no `limit` parameter. | Add `$ref` to `LimitParam`. |
| `list-endpoint-offset-param` | error | A list operation has no `offset` parameter. | Add `$ref` to `OffsetParam`. |
| `list-endpoint-200-response` | error | A list operation has no `200` response. | Add one. |
| `list-endpoint-response-schema` | error | A list operation's `200` has no `application/json` schema. | Add one. |
| `list-endpoint-response-items`, `-total`, `-limit`, `-offset` | error | A list response lacks that property. `$ref`s within the document are followed, and a `$ref` to the framework's `pagination.yaml` gives all but `items`. | Add the property, or `allOf` the shared `Pagination` beside `items`. |
| `list-endpoint-response-has-next` | warning | A list response has no `hasNext`. | Add it, or use the shared `Pagination`. |
| `list-endpoint-items-array` | error | A list response's `items` isn't an array. | Make it `type: array`. |
| `post-request-body` | error | A POST has no request body. | Add one. |
| `post-201-response` | error | A POST that creates a record has no `201` response. | Add one, or mark an operation answered outside the contracts with `x-relationship: { type: external }`. |
| `post-location-header` | warning | A POST's `201` response has no `Location` header. | Add one, giving the new record's URL. |
| `patch-request-body` | error | A PATCH has no request body. | Add one. |
| `patch-200-response` | error | A PATCH doesn't answer `200` with the record. | Add a `200` response. |
| `update-takes-read-only-field` | error | A PATCH takes a field the record marks `readOnly`, which the server sets. | Take it off the update's schema; if a state machine sets it, change it through an action. |
| `delete-204-response` | error | A DELETE doesn't answer `204`. | Add a `204` response. |
| `get-single-404` | error | A GET of one record doesn't answer `404`. | Add a `404` response. |
| `shared-400-response`, `shared-404-response`, `shared-500-response` | warning | A `400`, `404` or `500` response is written out instead of using the shared one. | `$ref` the framework's `components/responses.yaml`. |
| `operation-id-camel-case` | error | An `operationId` isn't camelCase. | Write it as a letter, then letters and digits, the first lower case, such as `listTickets`. |
| `event-stream-message-schema` | error | A `text/event-stream` response's schema describes the stream as a string, not one event. | Give the schema of each event's data, such as a `$ref` to the event. |
| `sort-without-x-sortable` | warning | An operation declares a `sort` parameter but no `x-sortable`, so every sort is refused. | Add `x-sortable` with the fields that may be sorted, or remove the parameter. |
| `sortable-param-required` | error | An operation has `x-sortable` but no sort parameter. | Add `$ref` to `SortParam`. |
| `sortable-field-unknown` | error | A field in `x-sortable.fields` isn't on the list's item schema. | Fix the name, or remove it. |
| `sortable-default-not-in-fields` | error | `x-sortable.default` names a field not in `fields`. | Add it to `fields`, or change the default. |
| `sortable-tie-breaker-unknown` | error | `x-sortable.tieBreaker` isn't on the list's item schema. | Fix the name. |
| `sortable-sensitive-field` | warning | A sortable field looks sensitive: it's marked `x-pii` or has an `x-data-classification`, or has a name such as `email` or `dateOfBirth`. Sort order can reveal a value even when the field isn't returned. | Remove it from `fields`, or leave it if sorting by it is intended. |
| `top-level-security` | error | A domain API's top-level `security` names a scheme that isn't one of the framework's shared ones, which release sets. | Remove it, change the shared schemes with an overlay, or set `security` on the operations that differ. |
| `adapter-name-and-mark` | warning | An API is named as an [adapter](adapters.md) (`…-adapter-openapi.yaml`) but not marked one with a root `x-relationship: { type: external }`, or the other way around. | Name and mark it both, or neither. |
| `invalid-example` | error | An example under `components.examples` doesn't match the schema its name gives: `TicketExample1` is a `Ticket`. | Change the example, or the schema. |

#### Fixing an example

The message after `invalid-example` says what doesn't match:

- `must NOT have unevaluated properties` (or `additional properties`): the
  example has a property the schema doesn't. Remove it, or add it to the
  schema.
- `must have required property 'name'`: add the field to the example.
- `/name: must be string`: use the type the schema declares (`"Printer jam"`,
  not `42`).
- `/status: must be one of open, resolved`: use one of the values listed.

### State machines

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `unknown-object` | error | A machine's `object` isn't a schema in any API. | Fix the name, or add the resource. |
| `resource-not-nested` | error | A machine governs a resource that isn't nested under its object's path. | Nest the resource under the object, or govern it from a machine of its own. |
| `unknown-state` | error | A transition's `from` or `to` isn't one of the machine's states. | Fix the name, or add the state. |
| `duplicate-id` | error | Two states, actions, procedures, guards or emitted events in one machine have the same id. | Rename one. |
| `unknown-guard` | error | A guard condition names a guard neither this file nor the framework declares. | Fix the name, or declare the guard. |
| `invalid-actor-role` | error | An actor role isn't a value of the set's `RoleType` enum. | Fix the role, or add it to `RoleType` with an overlay. |
| `missing-role-vocabulary` | error | The set has no `RoleType` enum, so roles can't be checked. | Validate the built set, which has the framework's. |
| `unknown-callable` | error | A `call:` by name names no procedure or action. | Fix the name, or declare it. |
| `unknown-param` | error | A procedure reads `$params.x` for a parameter it doesn't declare. | Declare it under `parameters:`. |
| `unknown-operation` | error | A `call:` by `operationId`, or a scenario step, names no operation in the set. | Fix the id. |
| `ambiguous-operation` | error | A `call:` names an operation id more than one document declares. | Give each operation its own id. |
| `unknown-call-path` | error | A `call: { METHOD: path }` names no endpoint. | Fix the path, or call by `operationId`. |
| `call-by-path-across-domains` | warning | A call by path goes into another domain, so it skips that API and routing. | Call the operation by its `operationId`. |
| `catch-never-runs` | error | `catch:` on a call that can't fail, such as a call to a procedure. | Call the operation by its `operationId`, or remove `catch:`. |
| `bind-never-binds` | error | `bind:` on a call that answers nothing. | Call the operation by its `operationId`, or remove `bind:`. |
| `unknown-endpoint` | error | A context's `from:` names no endpoint. | Fix the path. |
| `unknown-registry` | error | A context's `from:` names a registry the domain doesn't have. | Fix the domain or type. |
| `unknown-field` | error | `$variable.field` reads a field the bound schema doesn't have. | Fix the field, or add it to the schema. |
| `invalid-enum-value` | error | A CEL expression compares a field with a value its enum doesn't have. | Use one of the values listed. |
| `invalid-push-enum-value` | error | A step pushes a value onto a list field that its items' enum doesn't have. | Use one of the values listed. |
| `unknown-set-field` | error | A `set:` step names a field the machine's object doesn't have. | Fix the field, or add it. |
| `undeclared-emit` | error | A step emits an event the machine doesn't declare under `emits`. | Declare it under `emits`. |
| `emit-data` | error | The data a step emits doesn't fit the schema the event declares. | Change the data, or the event's schema. |
| `object-from-another-resource` | error | A step reads `$object` in a handler for an event about another resource, where there is none. | Read the record's id from `$this.subject` and its data from `$this.data`. |
| `transition-on-unrelated-event` | error | A handler transitions on an event about a resource this machine's object doesn't relate to, or relates to through more than one field. | Relate the fields with `x-relationship`, or drop `transition:` and work from `$this.subject`. |
| `unknown-ruleset` | error | An `evaluate:` step names a ruleset its domain doesn't have. | Fix the name; a step evaluates its own domain's rulesets. |
| `procedure-conditions` | error | A procedure has `conditions:`, which never run. | Write each as an `if:` step with a CEL condition. |
| `json-logic-expression` | error | A condition is JSON Logic, which contracts no longer take. | Write it as CEL; the message gives the CEL to write. |
| `renamed-key` | error | A machine has `events:`, now `on:`. | Rename it `on:`. |
| `extends-removed` | error | A state machine has `extends:`, which is no longer read. | Remove it, and declare guards and procedures in the document. |
| `deprecated-events-spec` | warning | `eventsSpec` is ignored. | Remove it; declare events under `emits:`. |
| `deprecated-api-spec` | warning | `apiSpec` is ignored: a machine attaches to the resource named for its object. | Remove it. |
| `deprecated-call-body` | warning | A call has `body:`, which is deprecated. | Write `requestBody: { payload: … }`. |
| `deprecated-schema-response` | warning | An action has `schema.response`, which is deprecated. | Write `response: { schema, payload }`. |

### Events

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `event-name-shape` | error | An event type isn't `{domain}.{resource}.{event}`, with the resource and event in snake_case. A version suffix such as `.v2` is allowed. | Rename it, such as `tickets.ticket.opened`. |
| `emit-type-undeclared` | error | A machine emits an event type the set doesn't document. | Declare it under the machine's `emits`, or in an AsyncAPI document. |
| `subscription-type-undeclared` | error | A machine listens for an event type the set doesn't document. | Fix the type, or declare the event where it's sent. |
| `duplicate-channel` | error | Two AsyncAPI documents declare the same event. | Declare it in one, and `$ref` it from the other. |
| `channel-generated` | error | An AsyncAPI document declares an event the build generates. | Remove it from the document. |

### Rules

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `cel-syntax` | error | An expression isn't valid CEL. | Fix the expression; the message says what's wrong. |
| `no-cycles` | error | Facts depend on each other in a cycle. | Break the cycle. |
| `no-unreachable` | error | A fact isn't used and isn't an output. | Use it, add it to `outputs`, or remove it. |
| `duplicate-fact` | error | A fact is declared more than once. | Remove the copy. |
| `constants-input` | error | An input is named `constants`, which hides the ruleset's constants. | Rename the input. |
| `fact-shadows-input` | error | A fact's path starts with an input's name. | Rename the fact. |
| `fact-is-a-group` | error | A path is both a fact and a group of facts. | Rename one. |
| `per-item-without-list` | error | A fact is on the items of something that isn't a list fact. | Declare the list with `as`, naming its items. |
| `as-name-in-use` | error | A list's `as` name is already an input, a fact or another name in scope. | Choose another name. |
| `item-field-name-in-use` | error | A per-item fact has the name of a field the items already have. | Rename the fact. |

### Other contracts

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `unknown-field-reference` | error | An SLA type condition, a metric filter, a composition filter or an `x-derived` expression reads a field the resource doesn't have. | Fix the field. |
| `bare-field-reference` | error | An expression reads a field without its record, such as `status` for `object.status`. | Write the record's name first; use `has(object.field)` to test for it. |
| `unknown-metric-dimension` | error | A metric's dimension isn't a field of the resource it counts. | Fix the dimension. |
| `not-a-catalog` | error | An entry in a config document isn't a catalog. | Write it as `{ resource: Name, entries: [...] }`. |
| `unknown-config-resource` | error | A catalog seeds a resource no API in its domain serves. | Fix the resource name. |
| `config-resource-without-source` | error | A resource a catalog seeds has no `source` field. | Add `source`, referring to the framework's `ConfigSource`. |
| `unknown-annotation-schema-key`, `-operations-key`, `-state-machine-key`, `-registry-key`, `-events-key`, `-facts-key` | error | A key in that section of an annotations document names no field, action, state, registry entry, event or fact. | Fix the key. |
| `registry-domains` | error | `registryDomains` lists a type under two domains, or under one that has no such registry. | List it under the one domain that has it. |
| `unknown-registry-citation` | error | An annotation cites a registry its domain doesn't have, or an entry the registry doesn't have. | Fix the id, or cite the right domain's registry with `registryDomains`. |
| `arazzo-shape` | error | A scenario is missing something Arazzo needs, such as a step's `stepId`, or names a source it doesn't declare. | Add or fix what the message names. |
| `unknown-source` | error | A scenario's source names a file the set doesn't have. | Fix the URL. |
| `unknown-workflow` | error | A scenario step or dependency names a workflow that isn't there. | Fix the id. |
| `unknown-step` | error | A scenario refers to a step that isn't an earlier step in its workflow. | Fix the step id, or reorder the steps. |
| `unknown-actor` | error | A scenario step names an actor `info.x-actors` doesn't list. | Add the actor, or fix the id. |

### Packages

| Rule | Severity | What it means | How to fix it |
|------|----------|---------------|---------------|
| `unknown-package-settings` | error | `packages` in the set's `blueprint.yaml` has settings for a package the set doesn't use. | Install the package, or remove its section. |
| `package-takes-no-settings` | error | Settings are given for a package that takes none. | Remove its section. |
| `package-settings-invalid` | error | A package's settings don't match its `settingsSchema`. | Fix the settings. |
| `settings-schema-invalid` | error | A package's `settingsSchema` isn't a usable JSON Schema. | Fix the schema, in that package. |
| `unpublished-file` | error | A package needs a file that its `package.json` `files` leaves out, so it won't be published. | Add it to `files`. |
| `validator-without-package` | error | A `blueprint.yaml` lists validators, but its folder has no `package.json` with a name. | Add a `package.json`. |
| `validator-package-not-installed` | error | A package lists validators but isn't installed where validation runs. | Install it, or validate where it's installed. |
| `validator-not-run`, `validator-failed`, `validator-output-invalid` | error | A package's validator couldn't be run, exited with an error, or printed something that isn't a list of findings. | Fix the validator, in that package. |
| `validator-unknown-document`, `validator-out-of-scope` | error | A package's validator reported on a document that isn't in the set, or isn't one of its own package's types. | Fix the validator, in that package. |
