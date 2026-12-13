/**
 * What intake's checklist type needs that its schema can't state: each item's
 * id is unique within its checklist. Validation runs this for every contract
 * set that has intake installed (blueprint.yaml, validators), and shows its
 * findings as @codeforamerica/blueprint-harness-intake/duplicate-item-id.
 */

const CHECKLIST = 'https://blueprint.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml';

/**
 * @param {{ docs: { path: string, content: any }[] }} input - The contract set
 *   (core's defs/validators.yaml, Input)
 * @returns {{ rule: string, message: string, path: string }[]} What it found
 *   (defs/validators.yaml, Output)
 */
export default function checklists({ docs }) {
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
  return findings;
}
