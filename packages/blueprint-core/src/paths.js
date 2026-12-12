/**
 * Bundled directory locations: the schemas and contracts this package ships.
 */

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const schemasDir = join(__dirname, '../base-contracts/schemas');
export const baseContractsDir = join(__dirname, '../base-contracts');
