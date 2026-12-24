#!/usr/bin/env node
/**
 * blueprint-scaffold: start the parts of a blueprint project that follow from
 * a name, so their author writes what's particular to them. One subcommand
 * for each part, in scaffold/, named for it.
 *
 * Usage:
 *   blueprint-scaffold project --name @your-org/tickets
 *   blueprint-scaffold domain tickets --resource Ticket [--states open,resolved]
 *   blueprint-scaffold resource Comment --domain tickets
 *   blueprint-scaffold state-machine Ticket --domain tickets --states open,resolved
 */

import { resolve } from 'path';
import { parseFlags } from './lib/flags.js';
import { scaffoldProject } from './scaffold/project.js';
import { scaffoldDomain } from './scaffold/domain.js';
import { scaffoldResource } from './scaffold/resource.js';
import { scaffoldStateMachine } from './scaffold/state-machine.js';

/** `open,resolved` → ['open', 'resolved']. */
const statesOf = (list) => (list ? list.split(',').map((state) => state.trim()).filter(Boolean) : null);

const HELP = `
blueprint-scaffold: start the parts of a blueprint project

Usage:
  blueprint-scaffold project --name NPM-NAME [--url PREFIX] [--out DIR]
  blueprint-scaffold domain DOMAIN --resource RESOURCE [--states STATES] [--out DIR]
  blueprint-scaffold resource RESOURCE --domain DOMAIN [--out DIR]
  blueprint-scaffold state-machine RESOURCE --domain DOMAIN --states STATES [--out DIR]

Run blueprint-scaffold SUBCOMMAND --help for what each one writes.
`;

const SUBCOMMANDS = {
  project: {
    help: `
blueprint-scaffold project: start a blueprint project

Writes blueprint.yaml, package.json, and contracts/ and docs/ folders: the
start of a contract set of your own, or of a package other projects use.

Usage:
  blueprint-scaffold project --name NPM-NAME [--url PREFIX] [--out DIR]

Options:
  --name NPM-NAME  The project's npm package name, such as @your-org/tickets.
                   It's how other projects install it and name it as a
                   dependency, and how validation names your checks' findings.
                   Use a scope your organization owns on npm.
  --url PREFIX     Only for a package other projects use: the URL prefix its
                   files are known by, ending in "/", such as
                   https://your-org.example/tickets/. Another project's $ref
                   names one of your files by this prefix plus its path under
                   contracts/. It's an identifier, not an address: nothing is
                   fetched from it, so it needn't be a live site, but use a
                   domain your organization controls, so no one else's package
                   claims it. Leave it out for a contract set no one else
                   refers to; you can add it to blueprint.yaml later.
  --out DIR        Where to write the files. Default: the current folder.
  -h, --help       Show this message.

Example:
  blueprint-scaffold project --name @your-org/tickets --out tickets
`,
    flags: { name: { type: 'string' }, url: { type: 'string' }, out: { type: 'string', default: '.' } },
    run: ({ name, url, out }) => {
      if (!name) throw new Error('--name is required.');
      return scaffoldProject({ name, url, out: resolve(out) });
    },
  },
  domain: {
    help: `
blueprint-scaffold domain: add a domain to a project

Writes, in the project:
  contracts/DOMAIN-openapi.yaml           its API, with its first resource's
                                          create, read, update, delete and list
                                          requests, schemas and one example
  docs/DOMAIN-architecture.md             its doc, with its sections to fill in
  contracts/scenarios/DOMAIN.arazzo.yaml  a scenario that creates a record and
                                          reads it back, a test from the start

With --states, the resource gets a state machine too, as
blueprint-scaffold state-machine gives one.

Usage:
  blueprint-scaffold domain DOMAIN --resource RESOURCE [--states STATES] [--out DIR]

Options:
  DOMAIN               The domain's name, in kebab-case, such as tickets.
  --resource RESOURCE  Its first resource, in PascalCase, such as Ticket.
  --states STATES      The states its records go through, in snake_case and in
                       order, the first where each starts, such as open,resolved.
  --out DIR            The project's folder, with its blueprint.yaml. Default:
                       the current folder.
  -h, --help           Show this message.

Example:
  blueprint-scaffold domain tickets --resource Ticket --states open,resolved
`,
    flags: { resource: { type: 'string' }, states: { type: 'string' }, out: { type: 'string', default: '.' } },
    run: ({ _: [domain], resource, states, out }) => {
      if (!domain) throw new Error('Name the domain, such as blueprint-scaffold domain tickets --resource Ticket.');
      if (!resource) throw new Error('--resource is required.');
      const written = scaffoldDomain({ root: resolve(out), domain, resource });
      if (!states) return written;
      const machine = scaffoldStateMachine({ root: resolve(out), domain, resource, states: statesOf(states) });
      return [...new Set([...written, ...machine])];
    },
  },
  resource: {
    help: `
blueprint-scaffold resource: add a resource to a domain

Adds to the domain's API, contracts/DOMAIN-openapi.yaml, the resource's
create, read, update, delete and list requests, schemas and one example. The
rest of the file stays as you wrote it, comments included.

Usage:
  blueprint-scaffold resource RESOURCE --domain DOMAIN [--out DIR]

Options:
  RESOURCE         The resource's name, in PascalCase, such as Comment.
  --domain DOMAIN  The domain to add it to, such as tickets.
  --out DIR        The project's folder, with its blueprint.yaml. Default: the
                   current folder.
  -h, --help       Show this message.

Example:
  blueprint-scaffold resource Comment --domain tickets
`,
    flags: { domain: { type: 'string' }, out: { type: 'string', default: '.' } },
    run: ({ _: [resource], domain, out }) => {
      if (!resource) throw new Error('Name the resource, such as blueprint-scaffold resource Comment --domain tickets.');
      if (!domain) throw new Error('--domain is required.');
      return scaffoldResource({ root: resolve(out), domain, resource });
    },
  },
  'state-machine': {
    help: `
blueprint-scaffold state-machine: give a resource a state machine

Adds a state machine for the resource to contracts/DOMAIN-state-machine.yaml,
with the states you name, the first where each record starts, and gives the
resource a status field whose values are those states. Write the actions that
move a record from one state to the next yourself: the scaffold can't know
them. Both files stay as you wrote them, comments included.

Usage:
  blueprint-scaffold state-machine RESOURCE --domain DOMAIN --states STATES [--out DIR]

Options:
  RESOURCE         The resource, in PascalCase, such as Ticket.
  --domain DOMAIN  Its domain, such as tickets.
  --states STATES  The states its records go through, in snake_case and in
                   order, the first where each starts, such as open,resolved.
  --out DIR        The project's folder, with its blueprint.yaml. Default: the
                   current folder.
  -h, --help       Show this message.

Example:
  blueprint-scaffold state-machine Ticket --domain tickets --states open,resolved
`,
    flags: { domain: { type: 'string' }, states: { type: 'string' }, out: { type: 'string', default: '.' } },
    run: ({ _: [resource], domain, states, out }) => {
      if (!resource) throw new Error('Name the resource, such as blueprint-scaffold state-machine Ticket --domain tickets --states open,resolved.');
      if (!domain) throw new Error('--domain is required.');
      return scaffoldStateMachine({ root: resolve(out), domain, resource, states: statesOf(states) });
    },
  },
};

const [subcommand, ...args] = process.argv.slice(2);
if (!subcommand || subcommand === '-h' || subcommand === '--help') {
  console.log(HELP);
  process.exit(subcommand ? 0 : 1);
}
const chosen = SUBCOMMANDS[subcommand];
if (!chosen) {
  console.error(`Error: no subcommand ${subcommand}. The subcommands: ${Object.keys(SUBCOMMANDS).join(', ')}.`);
  process.exit(1);
}
const flags = parseFlags({ ...chosen.flags, help: { type: 'boolean', short: 'h' } }, { positionals: true, args });
if (flags.help) {
  console.log(chosen.help);
  process.exit(0);
}
try {
  for (const path of chosen.run(flags)) console.log(`Wrote ${path}`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
