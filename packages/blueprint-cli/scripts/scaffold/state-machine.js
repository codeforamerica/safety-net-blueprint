/**
 * blueprint-scaffold state-machine: give a resource a state machine with the
 * states its author names, the first its initial state, and give the
 * resource a status field whose values are those states, so the two can't
 * disagree. The actions that move a record from one state to the next are
 * its author's to write: the scaffold can't know them.
 *
 * The domain's state machine file is created when there isn't one, and kept
 * as it was written when there is, the new machine added to it. The API's
 * file keeps its comments and formatting too.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import YAML from 'yaml';
import { toKebabCase, toPascalCase } from '../lib/names.js';
import { contractsFolder } from '../lib/contracts-folder.js';

/** A state's id, as the state machine schema allows it: snake_case. */
const STATE_ID = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/**
 * Add a machine for a resource to a state machine document.
 *
 * @param {import('yaml').Document} document - The domain's state machines
 * @param {string} resource - In PascalCase
 * @param {string[]} states - In order; the first is the initial state
 * @throws {Error} When the document already has a machine for the resource
 */
export function addMachine(document, resource, states) {
  const machines = document.get('machines');
  if (machines?.items?.some((machine) => machine.get('object') === resource)) {
    throw new Error(`The domain already has a state machine for ${resource}.`);
  }
  const machine = document.createNode({ object: resource, states: states.map((id) => ({ id })), initialState: states[0] });
  machine.commentBefore = ` ${resource}: add the actions that move a ${resource} from one state to the next,\n and a description of each state. See the behavioral contract DSL in\n blueprint-core's docs.`;
  if (machines) machines.add(machine);
  else document.set('machines', document.createNode([machine]));
}

/**
 * Give a resource's schema a status field whose values are its machine's states.
 *
 * @param {import('yaml').Document} document - The domain's API
 * @param {string} resource - In PascalCase
 * @throws {Error} When the API has no schema for the resource, or it already has a status field
 */
export function addStatus(document, resource) {
  const schema = document.getIn(['components', 'schemas', resource]);
  if (!schema) throw new Error(`The API has no schema named ${resource}.`);
  // The resource's own fields, beside the writable ones it takes with allOf.
  const own = schema.get('allOf')?.items?.find((part) => part.has('properties')) ?? schema;
  if (own.hasIn(['properties', 'status'])) throw new Error(`${resource} already has a status field.`);
  own.setIn(['properties', 'status'], document.createNode({
    type: 'string',
    readOnly: true,
    'x-enum-source': { source: 'states[].id', machine: resource },
    description: `Where the ${resource.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()} is in its steps. Its values are its state machine's states.`,
  }));
}

/**
 * Give a resource of a domain in a project a state machine.
 *
 * @param {{ root: string, domain: string, resource: string, states: string[] }} options
 * @returns {string[]} The files it wrote or changed
 * @throws {Error} When a state's name isn't snake_case, the domain has no API
 *   or no such resource, or the resource already has a machine or a status
 */
export function scaffoldStateMachine({ root, domain, resource, states }) {
  const name = toKebabCase(domain);
  const type = toPascalCase(resource);
  if (!states?.length) throw new Error('Name its states, in order, such as --states open,resolved.');
  const wrong = states.filter((id) => !STATE_ID.test(id));
  if (wrong.length) throw new Error(`A state's name is snake_case, such as awaiting_reply; not ${wrong.join(', ')}.`);
  const contracts = contractsFolder(root);
  const api = join(contracts, `${name}-openapi.yaml`);
  if (!existsSync(api)) throw new Error(`${api} isn't there. Start the domain with blueprint-scaffold domain ${name} --resource ${type}.`);
  const machinesPath = join(contracts, `${name}-state-machine.yaml`);

  const apiDocument = YAML.parseDocument(readFileSync(api, 'utf8'));
  addStatus(apiDocument, type);
  const machinesDocument = existsSync(machinesPath)
    ? YAML.parseDocument(readFileSync(machinesPath, 'utf8'))
    : YAML.parseDocument(`$schema: https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml\ndomain: ${name}\n`);
  addMachine(machinesDocument, type, states);

  writeFileSync(api, apiDocument.toString());
  writeFileSync(machinesPath, machinesDocument.toString());
  return [machinesPath, api];
}
