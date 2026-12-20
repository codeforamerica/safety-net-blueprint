/**
 * A data dictionary's field inventory, `{domain}-field-inventory.yaml`, read
 * back: each schema a section, with its fields.
 */

import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';

/**
 * A field inventory's sections, each a schema with its fields, in order.
 *
 * @param {string} filePath - `{domain}-field-inventory.yaml`
 * @returns {{ name: string, fields: { path: string, meta: object }[] }[]}
 */
export function parseDataModel(filePath) {
  const lines = readFileSync(filePath, 'utf8').split('\n');
  const sections = [];
  let current = null;

  for (const line of lines) {
    const sectionMatch = line.match(/^# ── (.+?) ─+$/);
    if (sectionMatch) {
      current = { name: sectionMatch[1].trim(), fields: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    const fieldMatch = line.match(/^([^#\s][^:]+):\s*(\{.+\})\s*$/);
    if (!fieldMatch) continue;
    const path = fieldMatch[1].trim();
    let meta;
    try {
      meta = yaml.load(fieldMatch[2], { schema: yaml.CORE_SCHEMA }) ?? {};
    } catch {
      meta = {};
    }
    current.fields.push({ path, meta });
  }

  return sections;
}
