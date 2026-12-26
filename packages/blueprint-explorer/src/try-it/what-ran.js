/**
 * What ran: the contract logic behind what Activity shows, inline.
 *
 * For a request, the state machine action its endpoint is, or the rules a
 * governed resource's create or update follows; for an event, each
 * subscription to it. Each shows what the contract says in words (its
 * description, the states it moves between and what it's allowed on), then
 * what it does as the contract has it: the declaration, the guards it names
 * and the procedures it calls. A link opens where the API reference documents
 * it in a new tab, so the page stays as it was.
 *
 * What ran is found from the contracts and the mock's routes, not from a
 * record the mock keeps: the request's endpoint names its action, and an
 * event's type names its subscriptions. A refused request's guards are
 * marked by the reasons the mock gave, which are the guards' descriptions.
 */

import { apiEndpointSlug } from '../lib/html.js';
import { HTTP_METHODS, apiPages, documented, domainOf, eventAnchor, recordPages } from '../lib/api-pages.js';
import { transitionHtml, stateBadge } from '../state-machine-docs/steps-html.js';
import { asYaml } from './contract-yaml.js';
import { POINTER, unlinkHiddenIn } from '../lib/hidden-sections.js';

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

export const WHAT_RAN_STYLE = `
  .ran { font: var(--text-xs)/1.5 var(--font-sans); color: #333; margin: 4px 0 6px; white-space: normal; word-break: normal; overflow-wrap: anywhere; }
  .ran > summary { cursor: pointer; color: var(--color-secondary); font-weight: 600; }
  .ran-body { border-left: 2px solid #eeeaf8; padding: 4px 0 4px 10px; margin: 4px 0 0 4px; }
  .ran-said { margin: 0 0 6px; }
  .ran-moves { margin: 0 0 6px; }
  .ran-guards { margin: -2px 0 6px 18px; padding: 0; }
  .ran .not-met { color: #b42318; }
  .ran-yaml { margin: 0; padding: 8px 10px; background: #fff; border: 1px solid #eee; border-radius: 4px; max-height: 24rem; overflow: auto;
    font: var(--code-sm)/1.45 var(--font-mono); white-space: pre; overflow-wrap: normal; }
  .ran a[target="_blank"]::after { content: ' ↗'; }
  .ran-whole { display: inline-block; margin-top: 6px; color: var(--color-secondary); }
`;

/** A request's path, without its query, against a route's `{param}` template. */
const matches = (template, path) => new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}$`).test(path);

/** Procedure ids a step list calls, and the ones those call. */
function calledProcedures(steps, procedures, found = new Set()) {
  for (const step of steps ?? []) {
    if (step.kind === 'call' && step.procedure && !found.has(step.procedure)) {
      found.add(step.procedure);
      const proc = procedures.find((p) => p.id === step.procedure);
      calledProcedures(proc?.steps, procedures, found);
    }
    calledProcedures(step.children, procedures, found);
  }
  return found;
}

/**
 * What ran, for the requests and events Activity shows.
 *
 * @param {object[]} docs - From `extract(contracts, 'docs')`
 * @param {{ routes: Map<string, object>, scope: string }} where - The mock's
 *   routes; the mock's folder, which the explorer's pages are beside
 */
export function whatRanFor(docs, { routes, scope }) {
  const page = (path) => new URL(`../${path}`, scope).href;
  // Where the API reference documents each call, record and event (api-pages.js).
  const apiDocs = documented(docs);
  const callPage = apiPages(apiDocs);
  const recordPage = recordPages(apiDocs);
  const reference = (file, anchor) => (file ? `${page(`api-reference/${file}.html`)}#${anchor}` : null);
  const callHref = (operationId) => {
    for (const doc of apiDocs) {
      for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
        const method = HTTP_METHODS.find((m) => item?.[m]?.operationId === operationId);
        if (method) return reference(callPage(domainOf(doc), method, path), apiEndpointSlug(method, path));
      }
    }
    return null;
  };
  // Each state machine, as authored and as normalized, with where it's documented.
  const machines = [];
  for (const doc of docs.filter((d) => d.type === 'state-machine')) {
    const normalized = doc.model?.machines ?? [];
    (doc.content?.machines ?? []).forEach((raw, index) => machines.push({
      doc, raw, model: normalized[index] ?? {},
      domain: doc.content?.domain,
      guards: [...(raw.guards ?? []), ...(doc.content?.guards ?? [])],
      procedures: [...(normalized[index]?.procedures ?? []), ...(doc.model?.procedures ?? [])],
      rawProcedures: [...(raw.procedures ?? []), ...(doc.content?.procedures ?? [])],
    }));
  }
  // Each governed resource's paths, by the schema it's named for.
  const resources = [];
  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const model = doc.model;
    const bases = (model?.servers ?? []).map((server) => server.base ?? '');
    for (const resource of model?.resources ?? []) {
      if (!resource.name) continue;
      for (const base of bases.length ? bases : ['']) {
        resources.push({ name: resource.name, collection: `${base}${resource.paths.collection}`, item: resource.paths.item && `${base}${resource.paths.item}` });
      }
    }
  }

  /**
   * One declaration's logic: what the contract says in words, then the contract.
   *
   * @param {{ title: string, machine: object, declared: object, normalized: object, href: string,
   *   transition?: object, refusal?: string, under?: (declared: object) => object }} what - `under` puts the
   *   declaration where the contract has it, for one that isn't an entry in a list
   */
  const logic = ({ title, machine, declared, normalized, href, transition, refusal, under }) => {
    const box = el('details', '', 'ran');
    box.append(el('summary', title));
    // Drawn when opened: Activity can hold a lot of rows.
    box.addEventListener('toggle', () => {
      if (!box.open || box.querySelector('.ran-body')) return;
      const body = el('div', '', 'ran-body');
      if (declared.description) body.append(el('p', declared.description.trim(), 'ran-said'));
      if (transition) {
        const moves = el('div', '', 'ran-moves');
        moves.innerHTML = transition.to ? transitionHtml(transition)
          : transition.from ? `Only from ${[transition.from].flat().map(stateBadge).join(' or ')}` : '';
        if (moves.innerHTML) body.append(moves);
      }
      // Who may, and the guards it names, each as its description says; the
      // ones a refusal gave as its reasons marked.
      const named = [...new Set((declared.guards ?? []).flatMap((clause) => clause.conditions ?? []))];
      const actors = [...new Set((declared.guards ?? []).flatMap((clause) => clause.actors ?? []))];
      const conditions = [
        ...(actors.length ? [{ said: `the caller is ${actors.join(' or ')}` }] : []),
        ...named.map((id) => {
          const said = machine.guards.find((guard) => guard.id === id)?.description?.trim().replace(/\.$/, '') ?? id;
          return { said, failed: Boolean(refusal) && refusal.includes(said) };
        }),
      ];
      const condition = ({ said, failed }) => el('span', `${said}${failed ? ' (not met)' : ''}`, failed ? 'not-met' : '');
      if (conditions.length === 1) {
        const line = el('p', 'Allowed when ', 'ran-said');
        line.append(condition(conditions[0]), '.');
        body.append(line);
      } else if (conditions.length) {
        body.append(el('p', 'Allowed when:', 'ran-said'));
        const list = el('ul', '', 'ran-guards');
        for (const each of conditions) {
          const item = el('li');
          item.append(condition(each));
          list.append(item);
        }
        body.append(list);
      }

      // What it does, as the contract has it: the declaration, then the
      // guards and procedures it uses.
      const used = calledProcedures(normalized?.steps, machine.procedures);
      const yaml = [
        (under ? asYaml(under(declared)) : asYaml([declared])).replace(/^\n/, ''),
        named.length ? `\n# The guards it names\nguards:${asYaml(machine.guards.filter((guard) => named.includes(guard.id)))}` : '',
        used.size ? `\n# The procedures it calls\nprocedures:${asYaml(machine.rawProcedures.filter((proc) => used.has(proc.id)))}` : '',
      ].join('\n');
      body.append(el('pre', yaml.trim(), 'ran-yaml'));

      if (href) {
        const where = Object.assign(el('a', 'In the API reference', 'ran-whole'), { href, target: '_blank', rel: 'noopener' });
        where.title = 'Opens in a new tab';
        where.setAttribute(POINTER, '');
        body.append(where);
      }
      box.append(body);
    });
    // Links into a section the site hides are shown as plain text.
    return unlinkHiddenIn(box, page(''));
  };

  return {
    /**
     * What a request ran: its action, or its resource's create or update rules.
     *
     * @param {{ method: string, path: string, status: number|null, shown?: string }} request - As Activity logged it
     * @returns {HTMLElement|null}
     */
    forRequest(request) {
      const path = request.path.split('?')[0];
      const refusal = request.status === 409 ? request.shown ?? '' : '';
      for (const [key, route] of routes ?? []) {
        const [method, template] = key.split(' ');
        if (method !== request.method || !matches(template, path)) continue;
        for (const machine of machines.filter((m) => m.doc.relativePath === route.source)) {
          const index = (machine.raw.actions ?? []).findIndex((action) => action.id === route.operationId);
          if (index < 0) continue;
          const declared = machine.raw.actions[index];
          return logic({
            title: `What ran: ${machine.raw.object} state machine › ${declared.id}`,
            machine, declared, normalized: machine.model.actions?.[index], transition: declared.transition, refusal,
            href: callHref(route.operationId),
          });
        }
        break;
      }
      // A governed resource's create or update.
      const change = request.method === 'POST' ? 'create' : ['PATCH', 'PUT'].includes(request.method) ? 'update' : null;
      if (!change) return null;
      const resource = resources.find((r) => matches(change === 'create' ? r.collection : r.item ?? '', path));
      if (!resource) return null;
      for (const machine of machines) {
        const declared = machine.raw.resources?.[resource.name]?.[change];
        if (!declared) continue;
        return logic({
          title: `What ran: ${machine.raw.object} state machine › ${resource.name} ${change}`,
          machine, declared, normalized: null, refusal,
          under: (rules) => ({ resources: { [resource.name]: { [change]: rules } } }),
          href: reference(recordPage(machine.domain, resource.name), 'fields'),
        });
      }
      return null;
    },

    /**
     * Each subscription to an event's type, as what ran when it arrived.
     *
     * @param {string} type
     * @returns {{ label: string, logic: HTMLElement }[]}
     */
    forEvent(type) {
      const found = [];
      for (const machine of machines) {
        (machine.raw.on ?? []).forEach((declared, index) => {
          if (declared.type !== type) return;
          const label = `${machine.raw.object} state machine`;
          found.push({
            label,
            logic: logic({
              title: label,
              machine, declared, normalized: machine.model.on?.[index], transition: declared.transition,
              href: reference(recordPage(machine.domain, machine.raw.object), eventAnchor(type)),
            }),
          });
        });
      }
      return found;
    },
  };
}
