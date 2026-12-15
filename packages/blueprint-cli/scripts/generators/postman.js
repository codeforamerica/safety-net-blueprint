#!/usr/bin/env node
/**
 * The CLI's release-phase generator of the Postman collection: what
 * blueprint-generate-postman-collection writes, made from the release, with
 * the environment's addresses and sign-in. The CLI's blueprint.yaml lists it.
 *
 * Like any generator, it reads the contract set as JSON on stdin and writes
 * its files as JSON on stdout (core's defs/generators.yaml, Output).
 */

import { load } from '@codeforamerica/blueprint-core';
import { postmanCollection } from '../lib/postman.js';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const docs = JSON.parse(text).docs.map(load);

const collection = postmanCollection(docs, { baseUrl: process.env.POSTMAN_BASE_URL });
process.stdout.write(JSON.stringify([{ path: 'postman-collection.json', content: JSON.stringify(collection, null, 2) }]));
