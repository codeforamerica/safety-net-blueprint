---
description: "Which standard to use before adding any new key, field, header or syntax."
---

# Standards

Read this before adding a mechanism — a key, a field, an extension, a
header, a syntax, a step. Each entry says when to use the standard, any
exception, and where the details are.

## Order of preference

Use an adopted standard, as the standard defines it. If none fits, borrow
from prior art and name the source in the design. Invent only when neither
fits, and say in the design that it's an invention, and why. When the
framework adopts a standard or first borrows from a source, its
maintainers add it here.

- adopted standard
- borrowed prior art
- invention, stated as one

## Adopted

### JSON Schema

- `version`: 2020-12
- `url`: [https://json-schema.org/draft/2020-12](https://json-schema.org/draft/2020-12)
- `use`: Use it for every data shape, in every contract type, and its keywords
  and formats before an x- extension.
- `exception`: It has no negative duration: write iCalendar's form (RFC 5545), e.g.
  -PT48H, and validate it with a `pattern`.
- `details`: [Schema locations](naming.md#schema-locations)

### OpenAPI

- `version`: 3.1.0
- `url`: [https://spec.openapis.org/oas/v3.1.0](https://spec.openapis.org/oas/v3.1.0)
- `use`: Use it to describe a domain's HTTP API, and its own constructs
  (deprecated, readOnly, links, securitySchemes) before an x- extension.
- `details`: [REST Resource Patterns](resources.md), [RPC endpoints](rpc.md#rpc-endpoints)

### AsyncAPI

- `version`: 3.0.0
- `url`: [https://www.asyncapi.com/docs/reference/specification/v3.0.0](https://www.asyncapi.com/docs/reference/specification/v3.0.0)
- `use`: Use it to declare the events a domain sends.
- `details`: [Event catalog](events.md#event-catalog): what's generated and what's written by hand

### CloudEvents

- `version`: 1.0
- `url`: [https://github.com/cloudevents/spec](https://github.com/cloudevents/spec)
- `use`: Use it as the envelope of every event. Before adding an envelope
  attribute, use one of its extensions if one fits. In use: Distributed
  Tracing (traceparent), Correlation (causationid), Auth Context (authid,
  authtype), Partitioning (partitionkey), which keeps an aggregate's events
  in order.
- `details`: [CloudEvents envelope](events.md#cloudevents-envelope), [Event ordering](events.md#event-ordering)

### Arazzo

- `version`: 1.1.0
- `url`: [https://spec.openapis.org/arazzo/v1.1.0.html](https://spec.openapis.org/arazzo/v1.1.0.html)
- `use`: Use it to write a scenario when you add or change a capability that
  takes several calls to see working. To take a value from a response,
  use a JSON Pointer (`$response.body#/id`) when it's at a fixed place,
  and a JSONPath selector when you find it by what it holds, such as one
  item in a list. When you change how the state machine DSL writes a
  call, keep Arazzo's shape for the parts they share (parameters,
  requestBody).
- `details`: [Scenarios](contract-files.md#scenarios)

### OpenAPI Overlay

- `version`: 1.0.0
- `url`: [https://spec.openapis.org/overlay/v1.0.0.html](https://spec.openapis.org/overlay/v1.0.0.html)
- `use`: Use it to change a contract file you build on but don't own, such as a
  framework file or a set you extend, of any contract type.
- `details`: [Change by overlay](contract-files.md#change-by-overlay), [Overlay Guide](../guides/overlay-guide.md)

### JSONPath

- `version`: RFC 9535
- `url`: [https://www.rfc-editor.org/rfc/rfc9535](https://www.rfc-editor.org/rfc/rfc9535)
- `use`: To name a field, write a field path: JSONPath limited to names and
  `[*]`, as in `$.ticket.comments[*].body`. To select parts of a
  contract file, as an overlay's targets do, or items in a response, as
  a scenario's selectors do, use full JSONPath.
- `exception`: Annotation keys, the keys of a data dictionary (the Explorer's list of a
  domain's fields) and rules input paths use another form (`ticket.comments[].body`). Write that form there, and field paths
  everywhere else.
- `details`: [Field paths](naming.md#field-paths)

### JSON Pointer

- `version`: RFC 6901
- `url`: [https://www.rfc-editor.org/rfc/rfc6901](https://www.rfc-editor.org/rfc/rfc6901)
- `use`: Use it to point at one field in one specific record, such as a JSON
  Patch's path into an editable composition (`/comments/{commentId}/body`),
  or a value at a fixed place in a response, as a scenario's
  `$response.body#/id` does. It addresses a list item only by position,
  so key records by id wherever a path has to name one.

### JSON Patch

- `version`: RFC 6902
- `url`: [https://www.rfc-editor.org/rfc/rfc6902](https://www.rfc-editor.org/rfc/rfc6902)
- `use`: Use it to change several related records in one request: an editable
  composition takes one as application/json-patch+json, applied all or
  nothing. An operation may carry members the RFC doesn't define, such as
  evidence; the RFC says they're ignored.
- `details`: [compositions-schema.yaml](../../base-contracts/schemas/compositions-schema.yaml) (`CompositionEditable`), [Editable composition](../patterns/composition.md#editable)

### SQL referential actions (ON DELETE)

- `version`: ISO/IEC 9075 (SQL), referential actions
- `url`: [PostgreSQL, Foreign Keys](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK)
- `use`: Use x-relationship's onDelete to say what deleting the named record does
  to the record holding the field, with SQL's names. cascade deletes it
  too. Leaving onDelete out is SQL's RESTRICT: the delete is refused while
  any record names it.
- `exception`: Only cascade is declared; SET NULL and SET DEFAULT aren't, until a
  contract needs them. SQL's default is NO ACTION, which differs from
  RESTRICT only in when the check runs; here there's one check, at the
  delete, so absent means RESTRICT.
- `details`: [x-relationship](extensions.md#x-relationship)

### UUID

- `version`: RFC 9562
- `url`: [https://www.rfc-editor.org/rfc/rfc9562](https://www.rfc-editor.org/rfc/rfc9562)
- `use`: Use it for every record id (format: uuid). A caller may choose a new
  record's id on create, so one request can name a record another change
  in it creates.
- `details`: [defs/operations.yaml](../../base-contracts/defs/operations.yaml) (`NewId`), [Create](resources.md#create)

### CEL

- `url`: [https://github.com/google/cel-spec](https://github.com/google/cel-spec)
- `use`: Use it for every expression.
- `details`: [Behavioral Contract DSL](../concepts/behavioral-contract-dsl.md)

### HTTP

- `url`: [https://www.rfc-editor.org/rfc/rfc9110](https://www.rfc-editor.org/rfc/rfc9110)
- `use`: Use methods, status codes and headers as RFC 9110 defines them, and
  the Idempotency-Key header (an IETF draft) to make a retried POST or a
  composition's PATCH safe. For a PATCH, answer as RFC 5789 sets out: 400
  for a malformed patch, 415 for a media type the operation doesn't take,
  409 when the data changed since it was read, and 422 for a change that
  can't be made.
- `exception`: Conditional requests (ETag, If-Match) aren't built: the mock
  server doesn't send or check them, and the framework contracts don't
  declare them ([Not built yet](http.md#not-built-yet)). Changes to one
  record take turns instead.
- `details`: [One change at a time](http.md#one-change-at-a-time), [Idempotency](http.md#idempotency)

### Problem Details for HTTP APIs

- `version`: RFC 9457
- `url`: [https://www.rfc-editor.org/rfc/rfc9457](https://www.rfc-editor.org/rfc/rfc9457)
- `use`: Use it for every error: application/problem+json, with `type`,
  `title`, `status` and `detail`. A problem's `type` is the URL of the
  package that defines its code, `problems/`, and the code in lowercase
  with hyphens. Two members the RFC allows are added: `code`, the code to
  check in code, and `details`, such as one entry per field that failed.
- `exception`: A `type` URL isn't served yet, since the contracts' domain
  isn't hosted; the RFC treats it as an identifier, and each site's page
  for the platform's problems registry says what each problem means.
- `details`: [Error body](http.md#error-body), [responses.yaml](../../base-contracts/components/responses.yaml) (`Error`)

## Borrowed

Prior art to borrow from where no adopted standard fits. Take a name or a
shape from it, and name the source in the design.

### CNCF Serverless Workflow

- `url`: [https://github.com/serverlessworkflow/specification](https://github.com/serverlessworkflow/specification)
- `use`: When you add or change a state machine step, use its name and shape
  where one fits. Don't adopt it wholesale.
- `details`: [Evaluating standards as alternatives to the custom DSL](../decisions/behavioral-contract-dsl-0002-evaluating-standards-as-alternatives-to-the-custom-dsl.md)

### OpenAPI discriminator

- `url`: [https://spec.openapis.org/oas/v3.1.0#discriminator-object](https://spec.openapis.org/oas/v3.1.0#discriminator-object)
- `use`: A polymorphic reference names its type field and maps type values to
  resources with x-relationship's discriminator, borrowing OpenAPI's
  propertyName and mapping. As in OpenAPI, a value without a mapping is
  taken as a name; here a resource's, in snake_case.
- `details`: [x-relationship](extensions.md#x-relationship)

### JSON:API client-generated ids

- `url`: [https://jsonapi.org/format/#crud-creating-client-ids](https://jsonapi.org/format/#crud-creating-client-ids)
- `use`: A create may carry the id the caller chose; without one the server sets
  it, and an id another record has is refused with 409.

### Domain-driven design

- `url`: [Domain-Driven Design Reference](https://www.domainlanguage.com/wp-content/uploads/2016/05/DDD_Reference_2015-03.pdf) (Evans), [DDD_Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html) (Fowler), [Context Mapper](https://contextmapper.org/docs/context-map/)
- `use`:
  - A domain is a bounded context: a part of the system whose words each
    have one meaning inside it.
  - Name how two contexts relate in DDD's context-mapping terms, as
    Context Mapper writes them. A context that uses another's API, events,
    records or registries as they're published is *conformist*, downstream
    of the other. One that translates them into its own words does so
    through an *anticorruption layer*. Contexts that use definitions no
    context owns share a *kernel*. The Explorer's context map works these
    out from the contracts.
  - An editable composition is an *aggregate*: a root record and the
    records changed with it, as one unit, all or nothing. Use the term when
    you describe what an editable composition holds.
- `details`: [Target architecture](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/target-architecture.md), principles 1 to 4

### Transactional outbox

- `url`: [https://microservices.io/patterns/data/transactional-outbox.html](https://microservices.io/patterns/data/transactional-outbox.html)
- `use`: An action or a reaction and the calls it makes to its own domain are one
  transaction, and their events are sent only when it succeeds. Say so
  when you describe what a failed call undoes.

### Saga

- `url`: [https://microservices.io/patterns/data/saga.html](https://microservices.io/patterns/data/saga.html)
- `use`: A call to another domain can't be rolled back. When a later failure has
  to undo it, handle the failure with `catch` and call what undoes it: a
  compensating action.

### Amazon States Language

- `url`: [https://states-language.net/spec.html](https://states-language.net/spec.html)
- `use`: When a step can fail, handle it with a `catch` on the step, as its Catch
  sits on a Task. To stop an action or reaction with an error, use a `fail`
  step, as its Fail state does.

### XState and SCXML

- `url`: [https://stately.ai/docs](https://stately.ai/docs)
- `use`: When you name a state machine concept, use their term before coining one.

### Twelve-Factor App, build, release, run

- `url`: [https://12factor.net/build-release-run](https://12factor.net/build-release-run)
- `use`: Building the contracts with the set's overlays is the build, once, the
  same for every environment. blueprint-release releases it for an
  environment without building again: the build and that environment's
  config, its values, sign-in and routing, in a folder of its own that
  needs nothing outside it. Whatever runs the contracts takes a release:
  an implementation, or the blueprint's reference implementation, the
  mock, in Node or in the Explorer's portal. Keep anything that differs
  by environment out of the build.
- `exception`: Borrow only this factor. Its config factor puts config in environment
  variables and advises against named environments, but how callers sign
  in differs in shape between environments, which a variable can't
  express, so it's an overlay (Kustomize below). Every other value that
  differs is a ${VAR} the environment's env file fills in at release.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Kustomize bases and overlays, with Flux variable substitution

- `url`: [https://kubectl.docs.kubernetes.io/references/kustomize/glossary/#overlay](https://kubectl.docs.kubernetes.io/references/kustomize/glossary/#overlay)
- `use`: Release the build for an environment as Kustomize applies an overlay to
  a base, then fill in ${VAR}s across the result from the environment's
  values, as Flux's postBuild substitution does
  (https://fluxcd.io/flux/components/kustomize/kustomizations/#post-build-variable-substitution).
  Keep the set's own overlays, which apply to every environment, in its
  overlays/ folder, passed to blueprint-build with --overlay. Keep
  everything about an environment in a folder of its own, named for it, as
  Kustomize keeps an overlay folder per environment: its values (.env), an
  overlay that changes only how callers sign in, its routing
  ([Routing](../concepts/routing.md)) and any tool's settings for it, such as the Explorer
  portal's (portal.yaml). blueprint-release takes the folder
  (--environment), or the files one by one (--env-variables,
  --env-overlay, --routing, --config). An environment that signs in as
  the build does has no overlay.
- `details`: [Overlay Guide](../guides/overlay-guide.md), [Build and Release](../concepts/build-and-release.md)

### Protocol Buffers compiler plugins

- `url`: [https://protobuf.dev/reference/cpp/api-docs/google.protobuf.compiler.plugin.pb](https://protobuf.dev/reference/cpp/api-docs/google.protobuf.compiler.plugin.pb)
- `use`: A package's validators and generators are commands in any language that
  read the contract set on stdin and write what they found, or the files
  they make, on stdout, as protoc runs a plugin with a request on stdin
  and reads its response on stdout. Keep stdout for that JSON alone;
  anything for people goes to stderr.
- `details`: [Contract Packages](../guides/contract-packages.md), [Contract types](../guides/contract-types.md)

### pyproject.toml tool tables

- `url`: [https://packaging.python.org/en/latest/specifications/pyproject-toml/](https://packaging.python.org/en/latest/specifications/pyproject-toml/)
- `use`: A set's settings for the packages it uses go under `packages` in its
  blueprint.yaml, one section per package's npm name, as each tool's
  settings go under [tool.NAME] in pyproject.toml. A package says what its
  section may hold with a JSON Schema in its own blueprint.yaml
  (`settingsSchema`), which validation checks it against.
- `details`: [Contract Packages](../guides/contract-packages.md)

### VS Code contribution points (contributes.configuration)

- `url`: [https://code.visualstudio.com/api/references/contribution-points#contributes.configuration](https://code.visualstudio.com/api/references/contribution-points#contributes.configuration)
- `use`: A package writes the JSON Schema of the settings a set can give it in
  its own blueprint.yaml, under `settingsSchema`, as a VS Code extension
  declares its settings as JSON Schema in its package.json, not in a
  separate file.
- `details`: [Contract Packages](../guides/contract-packages.md)

### Separate output folders by purpose (Maven, Gradle)

- `url`: [https://maven.apache.org/guides/introduction/introduction-to-the-standard-directory-layout.html](https://maven.apache.org/guides/introduction/introduction-to-the-standard-directory-layout.html)
- `use`: What a build makes for people and tools, such as a site, goes in dist,
  apart from the contracts, as Maven keeps target/site apart from
  target/classes and Gradle build/docs apart from build/classes; and like
  a jar that leaves the site out, a release doesn't carry it. The build's
  manifest names the folder, so nothing reads it as contracts.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Dereferenced bundles (Redocly, json-schema-ref-parser)

- `url`: [https://redocly.com/docs/cli/commands/bundle](https://redocly.com/docs/cli/commands/bundle)
- `use`: For a tool that can't follow a $ref into another file,
  blueprint-dereference writes a build or release with every $ref
  replaced by what it points to, as `redocly bundle --dereferenced` and
  json-schema-ref-parser's dereference do, from what's already built
  rather than building again.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Vite env files by mode

- `url`: [https://vite.dev/guide/env-and-mode](https://vite.dev/guide/env-and-mode)
- `use`: An env file names its environment: .env.production is production, as
  Vite loads .env.[mode] for a mode; production.env is too; a plain .env
  takes its folder's name.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Bundled function handlers (AWS CDK NodejsFunction, SST)

- `url`: [https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_lambda_nodejs-readme.html](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_lambda_nodejs-readme.html)
- `use`: Each module an environment's routing names as a handler is bundled with
  what it imports into the release's config/, as serverless tools bundle
  each function's handler with esbuild, so a release holds its adapters
  however the source is laid out. A package it imports by name stays an
  import: blueprint-portal bundles it for the browser, and for the mock
  server it's installed where the server runs, as those tools leave
  external modules to the runtime.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Content digests (OCI image digests)

- `url`: [https://github.com/opencontainers/image-spec/blob/main/descriptor.md](https://github.com/opencontainers/image-spec/blob/main/descriptor.md)
- `use`: A build's manifest names it by a SHA-256 of its contracts, as an image
  is named by its digest, and each release keeps the digest of the build
  it came from, so a tool given several releases, such as blueprint-portal,
  can tell they're of one build. The same contracts give the same digest.
- `details`: [Build and Release](../concepts/build-and-release.md)

### Runtime configuration for single-page apps

- `url`: [https://12factor.net/config](https://12factor.net/config)
- `use`: The Explorer's site, the documentation, is built once, and
  blueprint-portal adds what runs the contracts and gives it its
  environments, in environments.js and a script per environment, as a
  single-page app built once is given each deployment's configuration in
  a file it loads, rather than being built again per environment.
- `details`: [Explorer Portal](../../../blueprint-explorer/docs/guides/explorer-portal.md#environments)

### Stoplight Elements' mock server option

- `url`: [https://github.com/stoplightio/elements](https://github.com/stoplightio/elements)
- `use`: An environment's portal.yaml says mock: true or false, whether the page
  runs the mock, as Elements' mockUrl adds a Mock Server beside the API's
  own servers in Try It.
- `details`: [Explorer Portal](../../../blueprint-explorer/docs/guides/explorer-portal.md#portalyaml)

### Swagger UI's initOAuth

- `url`: [https://swagger.io/docs/open-source-tools/swagger-ui/usage/oauth2/](https://swagger.io/docs/open-source-tools/swagger-ui/usage/oauth2/)
- `use`: An environment's portal.yaml names the OAuth 2.0 client the page signs
  in as, under oauth: client_id, scopes and more query parameters, as
  Swagger UI's initOAuth takes clientId, scopes and
  additionalQueryStringParams. The provider and the flow come from the
  contracts' security scheme, as in Swagger UI.
- `details`: [Explorer Portal](../../../blueprint-explorer/docs/guides/explorer-portal.md#signing-in)

### npm dependency kinds

- `url`: [https://docs.npmjs.com/cli/v10/configuring-npm/package-json#devdependencies](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#devdependencies)
- `use`: A set's devDependencies are packages it uses, since npm installs them
  where the set is built; a package's aren't followed, since npm never
  installs a dependency's devDependencies. So a tool a set uses for itself,
  such as the Explorer, is a devDependency, and the packages that use the
  set don't get it.
- `details`: [Contract Packages](../guides/contract-packages.md)
