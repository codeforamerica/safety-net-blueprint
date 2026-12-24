/**
 * How the scaffold turns a name into each form the conventions use
 * (packages/blueprint-core/docs/conventions/naming.md): kebab-case for paths
 * and files, PascalCase for schemas, camelCase for operation ids and fields.
 */

import pluralizeWord from 'pluralize';

/** `MenuItem`, `menu item` or `menu_item` → `menu-item`. */
export function toKebabCase(str) {
  return str
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
}

/** `menu-item` → `MenuItem`. */
export function toPascalCase(str) {
  return str
    .split(/[-_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

/** `menu-item` → `menuItem`. */
export function toCamelCase(str) {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

/** English plurals, irregulars included (Child → Children), case kept (CaseWorker → CaseWorkers). */
export function pluralize(str) {
  return pluralizeWord(str);
}
