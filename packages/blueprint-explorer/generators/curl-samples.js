#!/usr/bin/env node
/**
 * A curl sample for every operation, as a build:core generator
 * (blueprint.yaml), written as Try it writes the request it sends
 * (src/lib/curl.js), in an overlay for each OpenAPI document (samples.js). It
 * runs after the build has made its operations, so those it generates have
 * one too. The address is the document's server, as the build gives it
 * (`${INTAKE_URL}`), which a release fills in.
 */

import { read } from './files.js';
import { sampleOverlays, spot } from './samples.js';
import { curl, shellQuote } from '../src/lib/curl.js';

const { docs } = await read();
process.stdout.write(JSON.stringify(await sampleOverlays(docs, {
  lang: 'curl',
  suffix: 'curl-samples',
  write: ({ server, path, method, parametersIn, type }) => curl({
    method,
    url: server + path.replace(/\{([^}]+)\}/g, (_, name) => spot(`path.${name}`)),
    query: parametersIn('query').map(({ name }) => [name, spot(`query.${name}`)]),
    headers: Object.fromEntries(parametersIn('header').map(({ name }) => [name, spot(`header.${name}`)])),
    type,
    data: type ? shellQuote(spot('body')) : undefined,
  }),
})));
