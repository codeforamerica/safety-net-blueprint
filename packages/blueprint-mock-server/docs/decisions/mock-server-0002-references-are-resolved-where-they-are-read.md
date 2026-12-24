---
description: "The mock keeps each contract's $ref references and follows one only where something needs to see through it, rather than dereferencing the specs first."
status: accepted
---

# References are resolved where they are read

## Context and Problem Statement

Contracts refer to each other with `$ref`, a JSON Schema and OpenAPI
reference to a schema or part of another document. The mock needs the schema
behind a reference to validate requests and seed data, fill in defaults and
build responses. It can either dereference the specs first, copying every
referenced schema into the place that refers to it, or keep the references
and follow each one where it's read.

## Decision Drivers

- Nothing is missing: every `$ref` in a contract set points at another
  document in the same set, so the set is already complete.
- Dereferencing copies each shared schema into every place that refers to
  it, so a set grows several times over, in memory and in the contracts
  artifact a browser downloads.
- `blueprint-bundle-contracts --domain` keeps one domain and follows its
  references to everything it uses. That works only while the references are
  there; a dereferenced set has copies with no record of where they came from.
- The usual dereferencer, `$RefParser`, reads files, which a browser page
  can't. Keeping it would mean a second mechanism for the browser, and two
  mechanisms that must agree.

## Considered Options

- **(A)** Dereference every spec with `$RefParser` before the mock reads it.
- **(B) ✓** Keep the references, and resolve each one where it's read.

## Decision Outcome

Chosen option: B. Resolution happens in three places, each the narrowest that
does the job:

- **One hop.** `src/schema-refs.js` follows a single `$ref` and returns the
  node that's already there, not a copy. Code walking a schema resolves each
  reference where it meets it, so the cost follows what is read.
- **The top of each schema.** `extractMetadata` resolves the first hop of what
  a handler needs whole: parameters, error responses, and the top of each
  request and response schema. References nested inside stay references.
- **Validation.** `src/schema-registry.js` registers every document with the
  JSON Schema validator, ajv, under an id made from its path, so a relative
  reference resolves the way a relative URL does.

### Consequences

- A schema is handed to ajv by a pointer into its registered document, not as
  an object: the pointer tells ajv which document to resolve its references
  from. A detached object has no base, and fails with
  `can't resolve reference … from id #`.
- Code that reads a schema follows `allOf` members and other references
  itself. Code that reads a member's properties without following it finds
  nothing, with no error.
- Test fixtures keep their references. A dereferenced fixture has none to
  resolve, so it can't catch code that fails to follow one.
- Whether every reference resolves is checked by core's `validate` when the
  contracts are built and released, so the mock doesn't check again.
- The script that makes up sample records from the schemas,
  `cli/generate-mock-data.js`, still dereferences a copy with `$RefParser`.
  It runs only in Node, on a release, whose references are file paths.

## More Information

From [mock-server](../mock-server.md).
