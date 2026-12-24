#!/usr/bin/env node
/**
 * Puts each of the set's intake checklists in intake's API: a field listing
 * the checklist's items received so far, which accepts only the checklist's
 * item ids, on the schema the set's settings for intake name (receivedOn,
 * settingsSchema in intake's blueprint.yaml), ApplicationWritable without one.
 * The build runs this in its build:load phase (blueprint.yaml, generators).
 *
 * For each checklist it returns two contracts, which join the set:
 * - checklists/SLUG.yaml, a JSON Schema of the items received, with intake's
 *   URL prefix, so another contract can $ref it
 * - overlays/SLUG.yaml, an overlay adding the field, its schema a $ref to the
 *   first file
 *
 * Like any generator, it reads the contract set as JSON on stdin and writes
 * its files as JSON on stdout (core's defs/generators.yaml, Output), so it
 * could as well be written in any other language.
 */

import yaml from 'js-yaml';

const CHECKLIST = 'https://contracts.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const { docs, settings } = JSON.parse(text);
const receivedOn = settings.receivedOn ?? 'ApplicationWritable';

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const camel = (name) => slug(name).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

const files = docs
  .filter((doc) => doc.content?.$schema === CHECKLIST && doc.content.domain === 'intake')
  .flatMap((doc) => {
    const { name, items } = doc.content;
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: `${name} received`,
      description: `Generated from ${doc.relativePath ?? doc.path}, the ${name} checklist.`,
      $defs: {
        Received: {
          title: 'Received',
          type: 'array',
          uniqueItems: true,
          items: { type: 'string', enum: items.map((item) => item.id) },
          description: `The items of the ${name} checklist received so far: ${items.map((item) => `${item.id}, ${item.label.toLowerCase()}`).join('; ')}.`,
        },
      },
    };
    const overlay = {
      overlay: '1.0.0',
      info: { title: `Add the ${name} checklist to applications`, version: '1.0.0' },
      'x-domain': 'intake',
      actions: [{
        target: `$.components.schemas.${receivedOn}.properties.${camel(name)}Received`,
        description: `What's been received of the ${name} checklist`,
        add: { $ref: `../checklists/${slug(name)}.yaml#/$defs/Received` },
      }],
    };
    return [
      { path: `checklists/${slug(name)}.yaml`, content: yaml.dump(schema) },
      { path: `overlays/${slug(name)}.yaml`, content: yaml.dump(overlay) },
    ];
  });

process.stdout.write(JSON.stringify(files));
