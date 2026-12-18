/**
 * The explorer's settings, as a contract set gives them in its blueprint.yaml
 * (packages, '@codeforamerica/blueprint-explorer'), which validation checks
 * against contracts/schemas/explorer-settings.yaml before the explorer runs.
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const schema = yaml.load(readFileSync(resolve(__dirname, '../../contracts/schemas/explorer-settings.yaml'), 'utf8'));

/** The site's sections, in the order they're built: the names `hide` takes, from the schema. */
export const SECTIONS = schema.properties.hide.items.enum;
