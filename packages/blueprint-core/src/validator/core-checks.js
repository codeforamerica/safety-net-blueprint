#!/usr/bin/env node
/**
 * Core's own checks across the contract set, as a validator like any
 * package's (defs/validators.yaml): it reads the Input as JSON on stdin and
 * writes the Output as JSON on stdout. validators.js runs it for every
 * validate, through the same runner as packages' validators.
 */

import { readFileSync } from 'fs';
import { extract } from '../extract.js';
import { duplicateRoutes } from './route-validator.js';
import { duplicateResources } from './resource-validator.js';
import { duplicateChannels } from './channel-validator.js';
import { duplicateOperationIds } from './operation-id-validator.js';
import { polymorphicReferenceErrors } from './polymorphic-validator.js';
import { duplicateDomainIds } from './domain-id-validator.js';
import { duplicateUrls } from './url-validator.js';

const CHECKS = [
  duplicateRoutes,
  duplicateResources,
  duplicateChannels,
  duplicateOperationIds,
  polymorphicReferenceErrors,
  duplicateDomainIds,
  duplicateUrls,
];

const docs = extract(JSON.parse(readFileSync(0, 'utf8')), 'docs');
process.stdout.write(JSON.stringify(CHECKS.flatMap((check) => check({ docs }))));
