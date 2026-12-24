---
description: "Put several related resources together at one endpoint, declared in a contract file."
---

# Composition

## Summary

A [composition](../concepts/resource-composition.md) is one endpoint that puts several of a domain's related resources together into the shape a screen, an export or another domain needs. It's declared in a contract file rather than written as a handler, so the contract and what the endpoint returns can't drift apart.

## Use when

- A client needs several related resources together, such as a ticket with its comments and attachments, and would otherwise make a call for each and join them itself.
- Another domain needs this domain's data put together or reduced in a way its resources don't give ([reading another domain's data](cross-domain-communication.md#read)).
- A client edits several records that change together and should be saved together or not at all.

## Don't use when

- One resource already gives the client what it needs. Instead: That resource's own operations.
- The value is computed from one record's own fields. Instead: A derived field on the resource's schema ([`x-derived`](../conventions/extensions.md#x-derived)).
- The data is a ruleset's inputs, in the ruleset's own terms. Instead: A mapping in the ruleset's domain, written as the `inputs:` of the state machine step that evaluates the ruleset (`evaluate:`), over what the owning domains publish. Domain-driven design calls this an anti-corruption layer. Don't reshape a composition into the ruleset's terms.
- The work changes records in another domain. Instead: A [command](cross-domain-communication.md#command) to that domain.

## Choose

Does the client only read it? Use a `view`. Is it a set of named sections someone steps through, each backed by its own resource? Use a `sectionView`. Does the client change the records together? Use `editable`. Set the type with `compositeType`.

Each composition has a root `resource` and an `endpoint`, and lists the related records it brings in under `include:`, each include keyed by the name it has in the response. Each include, and the root, is a node of the composition.

## Options

### view

#### Summary

The default: records put together to read.

#### Use when

- A screen, an export or another domain reads the records and changes nothing through the composition.

#### Rules

- Join each include to its parent with `bind:`, and narrow it with `filter:` and `fields:` rather than sending everything.
- Set `links: true` on a node whose records the client edits, so it gets each record's own URL to write to.

### sectionView

#### Summary

Named sections, each at its own endpoint, with an index that links to them.

#### Use when

- Someone moves through sections of a record, such as a ticket's details, comments and attachments on a review screen, and each section is a different resource.
- Progress or notes are kept per section, or per item in a section.

#### Rules

- List the sections under `sections:`, each keyed by its name, with the `resource` that backs it and the `bind:` that joins it to the root. The build serves an index of the sections at the composition's `endpoint`, each section's entry with the fields its `index:` names and a link, and each section at a path of its own, the endpoint's path followed by the section's name: `/tickets/{ticketId}/review/comments`. Leave out `index:` for a section the index only links to. Add nodes every section's response carries, such as notes kept per section, under `panel.include`.
- Expect each panel to take the standard search, pagination and sort parameters (`q`, `limit`, `offset`, `sort`) over its records, as any list endpoint does, and the index `q`, `limit` and `offset` over its sections. Declare `sortable` on a section, as `x-sortable` on a list endpoint, for the fields its panel can be sorted by; the index takes no `sort`.

  ```yaml
  ticketReview:
    compositeType: sectionView
    resource: Ticket
    endpoint:
      path: /tickets/{ticketId}/review
    sections:
      comments:
        resource: Comment
        bind: ticketId
        index:
          fields: [id, body]
      attachments: { resource: Attachment, bind: ticketId }
  ```

- Keep progress per section in the composition's `state:`; don't add fields to the underlying resources for it. Declare the fields a client writes in `state.schema`, with a PascalCase `name`; the build generates `{Name}Writable`, `{Name}` and `{Name}ListResponse` schemas from it, and adds `id`, `section`, `itemId` (for a section backed by a collection), `createdAt` and `updatedAt`, which you don't declare.
- Expect the state's paths to be the composition endpoint's parent path, then the state's name in kebab case, then `{section}`, then `{itemId}` for one item of a collection-backed section: `/tickets/{ticketId}/review-progress/{section}/{itemId}`. They take GET, PUT and PATCH only; there's no endpoint across all sections. A state record is created by the first PUT or PATCH to it, and until then reads return the schema's defaults.
- Set `flatten: true` on `state:` to return its fields at the top level of the response rather than under the state's name.

### editable

#### Summary

The records that change together, read as one document and changed with one JSON Patch ([RFC 6902](https://www.rfc-editor.org/rfc/rfc6902)), a list of changes to apply to a JSON document.

#### Use when

- A client edits an aggregate, the domain-driven design term for records that change together, such as an order with its items and payments, and the change must be kept whole or not at all.

#### Rules

- Include whole records, with no `fields`, `filter`, `flatten`, sections or panel, and bind every include to the root: includes don't nest. A patch has to see every record and know whose field it names; records refer to each other by id.
- Don't write the endpoint's operations. The build generates its `GET` and its `PATCH`, named `update{Name}`.
- Expect this shape: the root record under its resource's name with a lower-case first letter (`order`), and each include beside it, keyed by record id, or, for a singleton, one record or `null`.
- Send the `PATCH` a JSON Patch as `application/json-patch+json`, with an [Idempotency-Key](../conventions/http.md#idempotency), which it requires. It applies all or nothing. Put a `test` before a change that depends on a value the client read.
- Rely on each record's own operation to apply its part of the patch, as the caller, so its permissions, guards and events apply; don't add rules to the composition.
- To add a record and refer to it in the same patch, give it an id of the client's choosing (`/items/{newId}`); a create takes an optional `id` for this (`NewId` in the framework's base contracts), and refuses one already taken with `409`.
- A record the patch removes is deleted through its delete operation. Records that refer to it are deleted with it where their reference declares `onDelete: cascade` ([x-relationship](../conventions/extensions.md#x-relationship)); otherwise the delete, and the patch, is refused with `409`.
- Expect these errors, with nothing saved: `400` for a body that isn't a JSON Patch; `403` when a change's own operation doesn't let the caller make it; `409` when the data changed since it was read (a `test` fails, or a record's state refuses its change); `415` for another media type; and `422` for a patch that can't be applied: a path that names nothing, or a change the record's own operation would refuse, such as one to a `readOnly` field or to the field binding a record to the root.

## Rules

- Declare it in `{domain}-compositions.yaml`, in the domain that owns the root resource; the build adds its endpoint and schemas to that domain's API.
- Name it for what it holds, not for who reads it, so a second reader can use it.
- Write only through the records' own operations. A `view` and a `sectionView` write nothing to the resources they include; an `editable` composition makes each change through that record's operation.
- Set `endpoint: { parentLink: true }` when clients reach it from the root record, so the record links to it and clients follow the link rather than building the path.
- To change a composition that came from a package, overlay the compositions file ([overlay customization](overlay-customization.md)).

## Example

In a tickets domain, `ticketReview` is a `sectionView` of a ticket's comments and attachments, with review progress kept per section. In an orders domain, `orderDetails` is `editable`: the order, its items and its payments, changed with one JSON Patch.

## Rationale

[Resource Composition](../concepts/resource-composition.md)
