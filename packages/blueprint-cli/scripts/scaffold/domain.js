/**
 * blueprint-scaffold domain: a new domain in a project, with
 * in the project's contracts folder, the first its blueprint.yaml lists in
 * sources, and its docs/:
 *   DOMAIN-openapi.yaml                 its API, with its first resource's create,
 *                                        read, update, delete and list requests,
 *                                        schemas and one example, following the
 *                                        conventions
 *   docs/DOMAIN-architecture.md          its doc, its sections to fill in
 *   scenarios/DOMAIN.arazzo.yaml        a scenario that creates a record and
 *                                        reads it back, a test from the start
 *
 * The resource has no status field: one whose records go through steps gets it
 * from its state machine (state-machine.js), so the two can't disagree. Its
 * list request has no sort parameter, since nothing is declared sortable yet.
 */

import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join, relative } from 'path';
import { frameworkUrl } from '../lib/framework.js';
import { contractsFolder } from '../lib/contracts-folder.js';
import { toCamelCase, toKebabCase, toPascalCase, pluralize } from '../lib/names.js';

/**
 * The domain's API, its first resource's requests and schemas, as YAML.
 *
 * @param {string} domain
 * @param {string} resource - In PascalCase
 * @param {string} framework - The framework's URL prefix, such as `https://contracts.codeforamerica.org/core/`
 * @returns {string}
 */
export function apiSpec(domain, resource, framework) {
  const componentsPrefix = `${framework}components`;
  const resourcePlural = pluralize(resource);
  // Paths are kebab-case (naming.md): MenuItem is served at /menu-items.
  const resourcePath = toKebabCase(resourcePlural);
  const resourcePluralLower = resourcePath.replace(/-/g, ' ');
  const resourceIdParam = `${toCamelCase(resource)}Id`;

  const resourceLower = toKebabCase(resource).replace(/-/g, ' ');
  const resourceKebab = toKebabCase(resource);
  const xDomain = toKebabCase(domain);

  return `openapi: 3.1.0
info:
  title: ${resource} API
  version: 0.1.0
  x-domain: ${xDomain}
  x-status: alpha
  description: |
    REST API for managing ${resourcePluralLower}. The specification defines CRUD operations
    for creating, reading, updating, and deleting ${resourcePluralLower}.
  contact:
    name: API Support
    email: support@example.com
tags:
- name: ${resourcePlural}
  description: Manage ${resourcePluralLower}.
paths:
  "/${resourcePath}":
    get:
      summary: List ${resourcePluralLower}
      description: Retrieve a paginated list of ${resourcePluralLower}.
      operationId: list${resourcePlural}
      tags:
      - ${resourcePlural}
      parameters:
      - "$ref": "${componentsPrefix}/parameters.yaml#/SearchQueryParam"
      - "$ref": "${componentsPrefix}/parameters.yaml#/LimitParam"
      - "$ref": "${componentsPrefix}/parameters.yaml#/OffsetParam"
      responses:
        '200':
          description: A paginated collection of ${resourcePluralLower}.
          content:
            application/json:
              schema:
                "$ref": "#/components/schemas/${resource}List"
        '400':
          "$ref": "${componentsPrefix}/responses.yaml#/BadRequest"
        '500':
          "$ref": "${componentsPrefix}/responses.yaml#/InternalError"
    post:
      summary: Create a ${resource.toLowerCase()}
      description: Create a new ${resource.toLowerCase()} record.
      operationId: create${resource}
      tags:
      - ${resourcePlural}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              "$ref": "#/components/schemas/${resource}Create"
      responses:
        '201':
          description: ${resource} created successfully.
          headers:
            Location:
              description: URL of the newly created ${resource.toLowerCase()} resource.
              schema:
                type: string
                format: uri
          content:
            application/json:
              schema:
                "$ref": "#/components/schemas/${resource}"
        '400':
          "$ref": "${componentsPrefix}/responses.yaml#/BadRequest"
        '409':
          "$ref": "${componentsPrefix}/responses.yaml#/Conflict"
          description: Another ${resource.toLowerCase()} already has the id the request chose.
        '422':
          "$ref": "${componentsPrefix}/responses.yaml#/UnprocessableEntity"
        '500':
          "$ref": "${componentsPrefix}/responses.yaml#/InternalError"
  "/${resourcePath}/{${resourceIdParam}}":
    parameters:
    - "$ref": "#/components/parameters/${resource}IdParam"
    get:
      summary: Get a ${resource.toLowerCase()}
      description: Retrieve a single ${resource.toLowerCase()} by identifier.
      operationId: get${resource}
      tags:
      - ${resourcePlural}
      responses:
        '200':
          description: ${resource} retrieved successfully.
          content:
            application/json:
              schema:
                "$ref": "#/components/schemas/${resource}"
              examples:
                ${resource}Example1:
                  $ref: "#/components/examples/${resource}Example1"
        '404':
          "$ref": "${componentsPrefix}/responses.yaml#/NotFound"
        '500':
          "$ref": "${componentsPrefix}/responses.yaml#/InternalError"
    patch:
      summary: Update a ${resource.toLowerCase()}
      description: Apply partial updates to an existing ${resource.toLowerCase()}.
      operationId: update${resource}
      tags:
      - ${resourcePlural}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              "$ref": "#/components/schemas/${resource}Update"
      responses:
        '200':
          description: ${resource} updated successfully.
          content:
            application/json:
              schema:
                "$ref": "#/components/schemas/${resource}"
        '400':
          "$ref": "${componentsPrefix}/responses.yaml#/BadRequest"
        '404':
          "$ref": "${componentsPrefix}/responses.yaml#/NotFound"
        '422':
          "$ref": "${componentsPrefix}/responses.yaml#/UnprocessableEntity"
        '500':
          "$ref": "${componentsPrefix}/responses.yaml#/InternalError"
    delete:
      summary: Delete a ${resource.toLowerCase()}
      description: Permanently remove a ${resource.toLowerCase()} record.
      operationId: delete${resource}
      tags:
      - ${resourcePlural}
      responses:
        '204':
          description: ${resource} deleted successfully.
        '404':
          "$ref": "${componentsPrefix}/responses.yaml#/NotFound"
        '500':
          "$ref": "${componentsPrefix}/responses.yaml#/InternalError"
components:
  parameters:
    ${resource}IdParam:
      name: ${resourceIdParam}
      in: path
      required: true
      description: Unique identifier of the ${resource.toLowerCase()}.
      schema:
        type: string
        format: uuid
      example: 4d1f13f0-3e26-4c50-b2fb-8d140f7ec1c2
  schemas:
    # Writable base: client-writable fields only. ${resource}, ${resource}Create, and
    # ${resource}Update all extend it via allOf so write payloads never inherit
    # server-managed fields declared on the full read schema. The build leaves an id
    # declared here plain, and writes the set's relationship style (the related
    # record, or a link to it) into ${resource} instead, so only reads carry it.
    ${resource}Writable:
      type: object
      description: Client-writable fields of a ${resourceLower}.
      properties:
        name:
          type: string
          minLength: 1
          maxLength: 200
          description: Name of the ${resourceLower}.
        description:
          type: string
          maxLength: 1000
          description: Optional description.
    ${resource}:
      description: A ${resourceLower} record, including server-managed fields.
      unevaluatedProperties: false
      required:
        - id
        - name
        - createdAt
        - updatedAt
      allOf:
      - "$ref": "#/components/schemas/${resource}Writable"
      - type: object
        properties:
          id:
            type: string
            format: uuid
            readOnly: true
            description: Unique identifier, chosen by the creator or set by the server.
          createdAt:
            type: string
            format: date-time
            readOnly: true
            description: Timestamp when the ${resourceLower} was created.
          updatedAt:
            type: string
            format: date-time
            readOnly: true
            description: Timestamp when the ${resourceLower} was last updated.
    ${resource}Create:
      allOf:
      - "$ref": "#/components/schemas/${resource}Writable"
      - "$ref": "${framework}defs/operations.yaml#/$defs/NewId"
      - type: object
        description: |
          Payload to create a new ${resourceLower} record.

          Note: the caller may choose the id; without one, the server sets it. createdAt and updatedAt are server-generated (readOnly) and will be returned in the response.
        required:
          - name
    ${resource}Update:
      allOf:
      - "$ref": "#/components/schemas/${resource}Writable"
      - type: object
        description: |
          Payload to update one or more mutable fields of an existing ${resourceLower}. Partial updates are supported.

          Note: id, createdAt, and updatedAt are server-generated (readOnly) and cannot be updated.
        minProperties: 1
    ${resource}List:
      type: object
      additionalProperties: false
      required:
      - items
      - total
      - limit
      - offset
      properties:
        items:
          type: array
          items:
            "$ref": "#/components/schemas/${resource}"
        total:
          type: integer
          minimum: 0
          description: Total number of ${resourcePluralLower} available.
        limit:
          type: integer
          minimum: 1
          maximum: 100
          description: Maximum number of ${resourcePluralLower} requested.
        offset:
          type: integer
          minimum: 0
          description: Number of items skipped before the current page.
        hasNext:
          type: boolean
          description: Indicates whether more ${resourcePluralLower} are available beyond the current page.

  examples:
    ${resource}Example1:
      summary: Example ${resource} record
      value:
        id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
        name: "Example ${resource} 1"
        description: "This is an example ${resourceLower}."
        createdAt: "2024-01-15T10:30:00Z"
        updatedAt: "2024-01-15T10:30:00Z"
`;
}

/**
 * The domain's own doc, its sections as the doc convention lists them
 * (blueprint-core's docs/conventions/docs.md), each with a note on what goes in
 * it. The notes are HTML comments, so they show only to whoever edits it.
 */
export function domainDoc(domain, resource) {
  const name = toPascalCase(domain).replace(/([a-z])([A-Z])/g, '$1 $2');
  const note = (text) => `<!-- ${text} -->`;
  return `---
description: "${name}: TODO, one sentence saying what this domain does."
---

# ${name}

## Overview

${note('What the domain owns, what it produces, where its boundary sits, and the primary record and the steps it goes through. One paragraph.')}

## What happens during ${domain.replace(/-/g, ' ')}

${note('The steps of the work, numbered, in plain language.')}

## Entity model

### ${resource}

${note('What a ' + resource + ' is, and its key fields.')}

## Domain events

${note('A table of the events the domain sends: event, why it\'s needed, what sends it, who listens.')}

## Contract artifacts

${note('A table of the domain\'s contract files and what each holds.')}

## Key design decisions

${note('A table of the domain\'s decision records (decisions/), each linked: number, title, one-line summary.')}

## Out of scope

${note('What a reader might expect this domain to own that lives elsewhere, and where.')}
`;
}

/**
 * A scenario that creates a record and reads it back, so the domain has a
 * test from the start that runs against the mock server.
 */
export function starterScenario(domain, resource, specPath) {
  const idParam = `${toCamelCase(resource)}Id`;
  const source = toCamelCase(domain);
  return `arazzo: 1.1.0
info:
  title: Creating and reading a ${toKebabCase(resource).replace(/-/g, ' ')}
  version: 1.0.0
  x-domain: ${domain}
  description: |
    Creates a ${toKebabCase(resource).replace(/-/g, ' ')} and reads it back. A starting point: add the steps that show what the domain does.
sourceDescriptions:
  - name: ${source}
    url: ${specPath}
    type: openapi
components:
  parameters:
    caller:
      name: X-Caller-Id
      in: header
      value: someone
workflows:
  - workflowId: creatingAndReading
    summary: Creating and reading
    description: Create a ${toKebabCase(resource).replace(/-/g, ' ')}, then read it back.
    x-branch: main
    steps:
      - stepId: create
        description: Create a ${toKebabCase(resource).replace(/-/g, ' ')}
        operationId: $sourceDescriptions.${source}.create${resource}
        parameters:
          - reference: $components.parameters.caller
        requestBody:
          payload:
            name: Example ${toKebabCase(resource).replace(/-/g, ' ')}
        successCriteria:
          - condition: $statusCode == 201
        outputs:
          id: $response.body#/id
      - stepId: read
        description: Read it back
        operationId: $sourceDescriptions.${source}.get${resource}
        parameters:
          - reference: $components.parameters.caller
          - name: ${idParam}
            in: path
            value: $steps.create.outputs.id
        successCriteria:
          - condition: $statusCode == 200
          - condition: $response.body#/name == 'Example ${toKebabCase(resource).replace(/-/g, ' ')}'
`;
}

/**
 * Write a new domain into a project: its API, its doc and its starter scenario.
 *
 * @param {{ root: string, domain: string, resource: string }} options - The project's folder, the domain's name and its first resource's
 * @returns {string[]} The files it wrote
 * @throws {Error} When a file it would write is already there
 */
export function scaffoldDomain({ root, domain, resource }) {
  const name = toKebabCase(domain);
  const type = toPascalCase(resource);
  const contracts = contractsFolder(root);
  const files = {
    api: join(contracts, `${name}-openapi.yaml`),
    doc: join(root, 'docs', `${name}-architecture.md`),
    scenario: join(contracts, 'scenarios', `${name}.arazzo.yaml`),
  };
  for (const path of Object.values(files)) {
    if (existsSync(path)) throw new Error(`${path} is already there; not overwriting it.`);
  }
  for (const path of Object.values(files)) mkdirSync(dirname(path), { recursive: true });
  writeFileSync(files.api, apiSpec(name, type, frameworkUrl(root)));
  writeFileSync(files.doc, domainDoc(name, type));
  writeFileSync(files.scenario, starterScenario(name, type, relative(dirname(files.scenario), files.api)));
  return Object.values(files);
}
