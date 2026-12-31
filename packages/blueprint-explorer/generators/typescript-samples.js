#!/usr/bin/env node
/**
 * A TypeScript sample for every operation, as a build:core generator
 * (blueprint.yaml): a call through the generated client, written with
 * src/lib/typescript.js, in an overlay for each OpenAPI document
 * (samples.js). The client names each operation's function by its
 * operationId, so an operation without one has no sample. The body is the
 * request's JSON, which is TypeScript as it is.
 *
 * A parameter whose values the client exports as a constant, a string enum
 * its schema names, says so at the end of its line, with the values.
 */

import { read } from './files.js';
import { sampleOverlays, spot } from './samples.js';
import { clientCall, namespaceOf, Code, Commented } from '../src/lib/typescript.js';

/**
 * Each parameter in one place, with its spot: in quotes for a string, as a
 * string's value is written, and bare otherwise, so a number or a boolean
 * filled in is one.
 */
const spots = (parametersIn, where, namespace) => Object.fromEntries(parametersIn(where).map(({ name, schema, schemaName }) => {
  const value = spot(`${where}.${name}`);
  const written = !schema?.type || schema.type === 'string' ? value : new Code(value);
  const constant = schemaName && schema?.type === 'string' && Array.isArray(schema.enum) && schema.enum.length;
  return [name, constant ? new Commented(written, `${namespace}.${schemaName}: ${schema.enum.map((v) => `'${v}'`).join(' | ')}`) : written];
}));

const { docs } = await read();
process.stdout.write(JSON.stringify(await sampleOverlays(docs, {
  lang: 'TypeScript',
  suffix: 'typescript-samples',
  write: ({ doc, operation, parametersIn, type }) => {
    if (!operation.operationId) return null;
    const namespace = namespaceOf(doc.domain);
    return clientCall({
      namespace,
      operationId: operation.operationId,
      path: spots(parametersIn, 'path', namespace),
      query: spots(parametersIn, 'query', namespace),
      headers: spots(parametersIn, 'header', namespace),
      body: type ? spot('body') : undefined,
      stream: Object.entries(operation.responses ?? {})
        .some(([status, response]) => status.startsWith('2') && response?.content?.['text/event-stream']),
    });
  },
})));
