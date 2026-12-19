#!/usr/bin/env node
/**
 * What intake's checklist type needs that its schema can't state: each item's
 * id is unique within its checklist. Validation runs this for every contract
 * set that has intake installed (blueprint.yaml, validators), and shows its
 * findings as @codeforamerica/blueprint-harness-intake/duplicate-item-id.
 *
 * Like any validator, it reads the contract set as JSON on stdin and writes
 * what it found as JSON on stdout (core's defs/validators.yaml, Input and
 * Output), so it could as well be written in any other language.
 */

const CHECKLIST = 'https://contracts.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const { docs } = JSON.parse(text);

const findings = [];
for (const doc of docs.filter((d) => d.content?.$schema === CHECKLIST)) {
  const seen = new Set();
  (doc.content.items ?? []).forEach((item, i) => {
    if (seen.has(item.id)) {
      findings.push({
        rule: 'duplicate-item-id',
        message: `An earlier item's id is ${item.id} too. Give each item an id of its own.`,
        path: `${doc.path}#/items/${i}/id`,
      });
    }
    seen.add(item.id);
  });
}
process.stdout.write(JSON.stringify(findings));
