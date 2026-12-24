/**
 * blueprint-scaffold and its subcommands: project, domain, resource and
 * state-machine.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { scaffoldProject } from '../../scripts/scaffold/project.js';
import { apiSpec, scaffoldDomain } from '../../scripts/scaffold/domain.js';
import { pathPrefix, scaffoldResource } from '../../scripts/scaffold/resource.js';
import { scaffoldStateMachine } from '../../scripts/scaffold/state-machine.js';
import { frameworkUrl } from '../../scripts/lib/framework.js';

const SCRIPT = new URL('../../scripts/scaffold.js', import.meta.url).pathname;
const FRAMEWORK = 'https://contracts.codeforamerica.org/core/';

let out;
beforeEach(() => { out = realpathSync(mkdtempSync(join(tmpdir(), 'scaffold-'))); });
afterEach(() => rmSync(out, { recursive: true, force: true }));

const read = (path) => readFileSync(join(out, path), 'utf8');
const load = (path) => yaml.load(read(path));

describe('project', () => {
  test('with --url, writes a package: blueprint.yaml with its URL, package.json, contracts/ and docs/', () => {
    scaffoldProject({ name: '@x/tickets', url: 'https://example.org/tickets/', out });
    const pkg = JSON.parse(read('package.json'));
    assert.deepEqual(load('blueprint.yaml').sources, ['contracts']);
    assert.equal(load('blueprint.yaml').url, 'https://example.org/tickets/');
    assert.equal(pkg.name, '@x/tickets');
    assert.deepEqual(pkg.files, ['blueprint.yaml', 'contracts/', 'docs/']);
    assert.match(pkg.peerDependencies['@codeforamerica/blueprint-core'], /^>=\d+\.\d+\.\d+$/);
    assert.ok(existsSync(join(out, 'contracts')) && existsSync(join(out, 'docs')));
    // Settings are a contract set's, so a package gets none, not even commented.
    assert.doesNotMatch(read('blueprint.yaml'), /outputs/);
  });

  test('without --url, writes a set of its own, with no URL and a comment saying when to add one', () => {
    scaffoldProject({ name: '@x/tickets', out });
    assert.equal(load('blueprint.yaml').url, undefined);
    assert.match(read('blueprint.yaml'), /For a package other projects use, add the URL prefix/);
    assert.match(read('blueprint.yaml'), /^# outputs:\n#   generators: generated\n#   dist: dist$/m);
  });

  test("refuses to overwrite a package.json that's there, a name that isn't an npm name, and a URL without a trailing slash", () => {
    writeFileSync(join(out, 'package.json'), '{}');
    assert.throws(() => scaffoldProject({ name: '@x/tickets', out }), /already there/);
    assert.equal(read('package.json'), '{}');
    assert.throws(() => scaffoldProject({ name: 'Tickets Package', out }), /npm package name/);
    assert.throws(() => scaffoldProject({ name: '@x/tickets', url: 'https://example.org/tickets', out }), /ending in "\/"/);
  });
});

describe('domain', () => {
  beforeEach(() => scaffoldProject({ name: '@x/tickets', out }));

  test("writes the domain's API, its doc and a starter scenario", () => {
    scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' });
    const api = load('contracts/tickets-openapi.yaml');
    assert.equal(api.info['x-domain'], 'tickets');
    assert.ok(api.paths['/tickets'].post && api.paths['/tickets/{ticketId}'].delete);
    // A client may choose the id, so a create can find it taken.
    assert.match(api.paths['/tickets'].post.responses['409'].$ref, /responses\.yaml#\/Conflict$/);
    assert.match(read('docs/tickets-architecture.md'), /^---\ndescription: [\s\S]*^## Overview$/m);
    const scenario = load('contracts/scenarios/tickets.arazzo.yaml');
    assert.equal(scenario.sourceDescriptions[0].url, '../tickets-openapi.yaml');
    assert.deepEqual(scenario.workflows[0].steps.map((step) => step.operationId), [
      '$sourceDescriptions.tickets.createTicket', '$sourceDescriptions.tickets.getTicket',
    ]);
  });

  test("writes no status field, which a state machine gives, and no sort parameter, with nothing sortable", () => {
    const { paths, components } = yaml.load(apiSpec('tickets', 'Ticket', FRAMEWORK));
    assert.ok(!Object.keys(components.schemas.TicketWritable.properties).includes('status'));
    assert.ok(!paths['/tickets'].get.parameters.some((parameter) => String(parameter.$ref).endsWith('SortParam')));
    assert.ok(!('status' in components.examples.TicketExample1.value));
  });

  test("puts its files in the contracts folder the project's blueprint.yaml names", () => {
    writeFileSync(join(out, 'blueprint.yaml'), 'sources: [src]\n');
    scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' });
    assert.ok(existsSync(join(out, 'src/tickets-openapi.yaml')));
    assert.ok(existsSync(join(out, 'src/scenarios/tickets.arazzo.yaml')));
  });

  test("refuses to overwrite a domain that's there", () => {
    scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' });
    assert.throws(() => scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' }), /already there/);
  });
});

describe("the domain's API", () => {
  test('names its paths, operations and schemas for the resource, its domain in info', () => {
    const spec = apiSpec('menu', 'MenuItem', FRAMEWORK);
    assert.match(spec, /x-domain: menu/);
    assert.ok(!spec.includes('servers:'), 'the build gives it ${MENU_URL}');
    for (const text of ['"/menu-items"', '"/menu-items/{menuItemId}"', 'operationId: listMenuItems', 'operationId: createMenuItem',
      'operationId: getMenuItem', 'operationId: updateMenuItem', 'operationId: deleteMenuItem']) {
      assert.ok(spec.includes(text), text);
    }
  });

  test('uses the right plural for an irregular name', () => {
    const spec = apiSpec('families', 'Child', FRAMEWORK);
    assert.ok(spec.includes('"/children"') && spec.includes('operationId: listChildren'));
    assert.ok(!/childs/i.test(spec));
  });

  test('refers to the framework components by their URL', () => {
    const spec = apiSpec('tickets', 'Ticket', FRAMEWORK);
    assert.ok(spec.includes(`"$ref": "${FRAMEWORK}components/parameters.yaml#/SearchQueryParam"`));
    assert.ok(spec.includes(`"$ref": "${FRAMEWORK}components/responses.yaml#/BadRequest"`));
  });

  test('keeps what a client writes apart from what the server sets', () => {
    const { components } = yaml.load(apiSpec('tickets', 'Ticket', FRAMEWORK));
    const { TicketWritable, Ticket, TicketCreate, TicketUpdate } = components.schemas;
    const writable = { $ref: '#/components/schemas/TicketWritable' };
    assert.deepEqual(Object.keys(TicketWritable.properties), ['name', 'description']);
    assert.deepEqual(Ticket.allOf[0], writable);
    assert.deepEqual(Object.keys(Ticket.allOf[1].properties), ['id', 'createdAt', 'updatedAt']);
    assert.deepEqual(TicketCreate.allOf[0], writable);
    assert.deepEqual(TicketCreate.allOf[1], { $ref: `${FRAMEWORK}defs/operations.yaml#/$defs/NewId` },
      'a client may choose the new record\'s id');
    assert.deepEqual(TicketCreate.allOf[2].required, ['name']);
    assert.deepEqual(TicketUpdate.allOf[0], writable);
    assert.equal(TicketUpdate.allOf[1].minProperties, 1);
  });

  test("is the framework's URL, as its blueprint.yaml gives it, from any folder", () => {
    assert.equal(frameworkUrl(out), FRAMEWORK);
  });
});

describe('resource', () => {
  beforeEach(() => {
    scaffoldProject({ name: '@x/tickets', out });
    scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' });
  });

  test("adds the resource's requests and schemas, and keeps the rest of the file as written", () => {
    const path = join(out, 'contracts/tickets-openapi.yaml');
    writeFileSync(path, read('contracts/tickets-openapi.yaml').replace('info:', '# A note of my own.\ninfo:'));
    scaffoldResource({ root: out, domain: 'tickets', resource: 'Comment' });
    const api = load('contracts/tickets-openapi.yaml');
    assert.ok(api.paths['/comments'] && api.paths['/comments/{commentId}']);
    assert.ok(api.components.schemas.Comment && api.components.schemas.Ticket);
    assert.deepEqual(api.tags.map((tag) => tag.name), ['Tickets', 'Comments']);
    assert.match(read('contracts/tickets-openapi.yaml'), /# A note of my own\.\ninfo:/);
  });

  test("shares the prefix the API's paths have", () => {
    assert.equal(pathPrefix({ '/workflow/tasks': {}, '/workflow/tasks/{taskId}': {} }), '/workflow');
    assert.equal(pathPrefix({ '/tickets': {} }), '');
  });

  test("refuses a resource the domain has, and a domain that isn't there", () => {
    assert.throws(() => scaffoldResource({ root: out, domain: 'tickets', resource: 'Ticket' }), /already has a schema named Ticket/);
    assert.throws(() => scaffoldResource({ root: out, domain: 'orders', resource: 'Order' }), /blueprint-scaffold domain orders/);
  });
});

describe('state-machine', () => {
  beforeEach(() => {
    scaffoldProject({ name: '@x/tickets', out });
    scaffoldDomain({ root: out, domain: 'tickets', resource: 'Ticket' });
  });

  test('writes a machine with the states given, the first its start, and a status field whose values are its states', () => {
    scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: ['open', 'resolved'] });
    const machines = load('contracts/tickets-state-machine.yaml');
    assert.equal(machines.domain, 'tickets');
    assert.deepEqual(machines.machines[0], { object: 'Ticket', states: [{ id: 'open' }, { id: 'resolved' }], initialState: 'open' });
    const status = load('contracts/tickets-openapi.yaml').components.schemas.Ticket.allOf[1].properties.status;
    assert.deepEqual(status['x-enum-source'], { source: 'states[].id', machine: 'Ticket' });
    assert.equal(status.readOnly, true);
  });

  test("adds another resource's machine to the domain's file, keeping what's there", () => {
    scaffoldResource({ root: out, domain: 'tickets', resource: 'Comment' });
    scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: ['open', 'resolved'] });
    const path = join(out, 'contracts/tickets-state-machine.yaml');
    writeFileSync(path, `${read('contracts/tickets-state-machine.yaml')}# A note of my own.\n`);
    scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Comment', states: ['draft', 'posted'] });
    assert.deepEqual(load('contracts/tickets-state-machine.yaml').machines.map((machine) => machine.object), ['Ticket', 'Comment']);
    assert.match(read('contracts/tickets-state-machine.yaml'), /# A note of my own\./);
  });

  test("refuses a state that isn't snake_case, no states, and a resource that has a machine", () => {
    assert.throws(() => scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: ['Open'] }), /snake_case.*Open/);
    assert.throws(() => scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: [] }), /Name its states/);
    scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: ['open'] });
    assert.throws(() => scaffoldStateMachine({ root: out, domain: 'tickets', resource: 'Ticket', states: ['open'] }), /already has a status field/);
  });
});

describe('the command', () => {
  test('runs each subcommand, domain with --states giving a state machine too', () => {
    execFileSync(process.execPath, [SCRIPT, 'project', '--name', '@x/tickets', '--out', out]);
    const said = execFileSync(process.execPath, [SCRIPT, 'domain', 'tickets', '--resource', 'Ticket', '--states', 'open,resolved', '--out', out], { encoding: 'utf8' });
    assert.match(said, /Wrote .*tickets-openapi\.yaml/);
    assert.match(said, /Wrote .*tickets-state-machine\.yaml/);
    execFileSync(process.execPath, [SCRIPT, 'resource', 'Comment', '--domain', 'tickets', '--out', out]);
    execFileSync(process.execPath, [SCRIPT, 'state-machine', 'Comment', '--domain', 'tickets', '--states', 'draft,posted', '--out', out]);
    assert.equal(load('contracts/tickets-state-machine.yaml').machines.length, 2);
  });

  test("lists its subcommands, explains each with --help, and names one it doesn't have", () => {
    const { stdout, status } = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.equal(status, 1);
    assert.match(stdout, /blueprint-scaffold state-machine RESOURCE --domain DOMAIN --states STATES/);
    assert.match(execFileSync(process.execPath, [SCRIPT, 'domain', '--help'], { encoding: 'utf8' }), /--resource RESOURCE +Its first resource/);
    const unknown = spawnSync(process.execPath, [SCRIPT, 'api'], { encoding: 'utf8' });
    assert.match(unknown.stderr, /no subcommand api\. The subcommands: project, domain, resource, state-machine/);
  });

  test('says what a subcommand needs when it is left out', () => {
    const { stderr, status } = spawnSync(process.execPath, [SCRIPT, 'project'], { encoding: 'utf8' });
    assert.equal(status, 1);
    assert.match(stderr, /--name is required/);
  });
});
