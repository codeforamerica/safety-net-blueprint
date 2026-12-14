import { readdirSync, rmSync, mkdirSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
import { generate, generateOverview, generateEventsPage } from './generate.js';
import { buildEventIndex } from '../contract-nav.js';
import { eventSenders, callTargets } from '../lib/event-senders.js';
import { discover, extract, load } from '@codeforamerica/blueprint-core';
import { stateMachineView } from './walk.js';
import { generateHtml, generateOverviewHtml, generateEventsHtml } from './generate-html.js';
import { specDirOption } from '../lib/paths.js';
import { scriptFlags } from '../lib/flags.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, specDir: string }} opts
 */
export function build({ contentDir, specDir, resolvedDir }) {
  specDir = specDirOption(specDir, resolvedDir);
const outputDir = join(contentDir, 'state-machine-docs');
const hubHref = relative(outputDir, join(contentDir, 'index.html'));
mkdirSync(outputDir, { recursive: true });
readdirSync(outputDir).filter(f => f.endsWith('.html')).forEach(f => rmSync(join(outputDir, f)));

const stateMachines = discover(specDir, 'state-machine').map(load);

// Returning, not exiting: this is one call inside build.js, and a contract
// set with no state machines is a reason to write nothing here rather than
// to end everybody else's build. See rules-docs for what that cost.
if (!stateMachines.length) {
  console.log(`No state machine contracts found in ${specDir} — skipping state-machine-docs`);
  return { skipped: 'no state machines in the contract set' };
}

// A base state machine declares shared procedures and no machines of its
// own; there is nothing to document for it.
// What each machine attaches to comes from core, which needs the whole set.
const set = discover(specDir).map(load);
const entries = extract(set, 'state-machines');
// A domain's page shows every machine its documents declare: communication
// has one document for transcripts and one for transcription sessions.
const byDomain = new Map();
for (const view of stateMachines
  .filter((doc) => doc.domain && Array.isArray(doc.content?.machines))
  .map((doc) => stateMachineView(doc, entries, set))) {
  const seen = byDomain.get(view.domain);
  byDomain.set(view.domain, seen ? {
    ...seen,
    apis: [...new Set([...seen.apis, ...view.apis])],
    machines: [...seen.machines, ...view.machines],
    procedures: [...seen.procedures, ...view.procedures],
  } : view);
}
const domains = [...byDomain.values()];

const eventIndex = buildEventIndex(stateMachines);

const apiDocs = discover(specDir, 'openapi').map(load);
const endpointIndex = extract(apiDocs, 'relationships');
const senderOf = eventSenders(eventIndex, apiDocs);

// What each procedure emits — platform's requestTimer emits
// platform.timer.requested — so a machine calling one is seen to publish it.
// Keyed by the calling machine's domain and object, and the id, as a call
// resolves it: the machine's own, else its document's, else the one its
// document extends.
const procedureEmits = new Map();
const emitsOf = (node, found = []) => {
  if (Array.isArray(node)) node.forEach((item) => emitsOf(item, found));
  else if (node && typeof node === 'object') {
    if (typeof node.emit?.type === 'string') found.push(node.emit.type);
    Object.values(node).forEach((value) => emitsOf(value, found));
  }
  return found;
};
for (const { domain, object, stateMachine, machine } of entries) {
  const callable = [...(stateMachine._platformProcedures ?? []), ...(stateMachine.procedures ?? []), ...(machine.procedures ?? [])];
  for (const procedure of callable) procedureEmits.set(`${domain}:${object}:${procedure.id}`, emitsOf(procedure));
}

// What steps publish themselves: their emits, and the procedures they call.
const ownEmits = (steps, domain, object) => (steps ?? []).flatMap((step) => [
  ...(step.kind === 'emit' && step.type ? [step.type] : []),
  ...(step.kind === 'call' && step.procedure
    ? procedureEmits.get(`${domain}:${object}:${step.procedure}`) ?? [] : []),
  ...ownEmits(step.children, domain, object),
]);
const actionEmits = new Map();
for (const sm of domains) {
  for (const machine of sm.machines) {
    for (const action of machine.actions ?? []) actionEmits.set(`${sm.domain}:${machine.object}:${action.id}`, ownEmits(action.steps, sm.domain, machine.object));
  }
}
// And what the endpoints they call send: a write's created, updated or deleted
// event, or what the action an endpoint runs emits.
const targetOf = callTargets(apiDocs);
const stepEmits = (steps, domain, object) => [
  ...ownEmits(steps, domain, object).map((type) => ({ type })),
  ...(function calls(list) {
    return (list ?? []).flatMap((step) => {
      const target = step.kind === 'call' && !step.procedure ? targetOf(step.request) : null;
      const rel = target?.relationship;
      const types = target?.event ? [target.event] : rel ? actionEmits.get(`${rel.domain}:${rel.resource}:${rel.id}`) ?? [] : [];
      return [...types.map((type) => ({ type, via: target })), ...calls(step.children)];
    });
  })(steps),
];

console.log(`Generating state machine docs for ${domains.length} domain(s)...`);

for (const sm of domains) {
  generate(sm, outputDir, eventIndex, domains);
  generateHtml(sm, outputDir, eventIndex, domains, hubHref, endpointIndex, senderOf, stepEmits, targetOf);
}

generateOverview(domains, outputDir);
generateOverviewHtml(domains, outputDir, eventIndex, hubHref);
generateEventsPage(eventIndex, domains, outputDir);
generateEventsHtml(eventIndex, domains, outputDir, hubHref);
console.log('Done.');
} // end build()

// CLI entry point
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flags = scriptFlags('Usage: node build.js --content=<path> [--spec=<path>]', { required: ['content'] });
  build({ contentDir: flags.content, specDir: flags.spec });
}
