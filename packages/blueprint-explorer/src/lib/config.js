/**
 * Config loader with schema validation.
 *
 * Loads and validates a content package's config.yaml against
 * schemas/config.schema.json. Fails fast with a clear error on invalid config.
 */

import { existsSync, readFileSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import Ajv from 'ajv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(__dirname, '../../schemas/config.schema.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

/** The site's sections, in the order they're built: the names `hide` and `only` take, from the schema. */
export const SECTIONS = schema.properties.hide.items.enum;

const ajv = new Ajv({ allErrors: true, formats: { uri: true } });
const validate = ajv.compile(schema);

/**
 * Load and validate config.yaml from a content package directory.
 * Exits with an error message if validation fails. Every setting in it is
 * optional — the domains come from the contracts — so a project without one
 * gets the defaults.
 *
 * @param {string} contentDir - Absolute path to the content package directory.
 * @returns {object} Validated config object.
 */
export function loadConfig(contentDir) {
  const configPath = join(contentDir, 'config.yaml');
  if (!existsSync(configPath)) return { name: 'Blueprint' };
  const config = yaml.load(readFileSync(configPath, 'utf8'));
  if (!validate(config)) {
    const errors = validate.errors
      .map(e => `  ${e.instancePath || '(root)'} ${e.message}${e.params?.allowedValues ? `: ${e.params.allowedValues.join(', ')}` : ''}`)
      .join('\n');
    console.error(`config.yaml validation failed:\n${errors}`);
    process.exit(1);
  }
  return config;
}
