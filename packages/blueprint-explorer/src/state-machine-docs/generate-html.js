/**
 * generate-html.js
 *
 * HTML output for state machine documentation.
 * Generates each domain's {domain}.html into the output directory; the
 * context's tabs (lib/context-tabs.js) lead to it.
 * Called by build.js alongside the existing markdown generator.
 */

import { writeFileSync, mkdirSync } from 'fs';
import path from 'path';
import { COLORS } from '../lib/theme.js';
import { esc, titleCase, apiReferenceLink, apiEndpointSlug, actionAnchor, subscriptionAnchor } from '../lib/html.js';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { stateColor, transitionHtml, eventChip, stepsHtml } from './steps-html.js';


// ── Shared helpers ────────────────────────────────────────────────────────────

function getActors(guards) {
  const entry = (guards || []).find(g => g.actors);
  return entry?.actors || [];
}

function stripRpcPrefix(desc) {
  if (!desc) return null;
  return desc.replace(/^(POST|GET|PATCH|PUT|DELETE)\s+\S+\s+[—\-–]+\s*/i, '').trim();
}

function humanActors(actors) {
  if (!actors.length) return null;
  if (actors.length === 1 && actors[0] === 'system') return 'System';
  return actors.map(a => titleCase(a)).join(', ');
}

function allProcedures(machine, sm) {
  return [...(machine.procedures || []), ...(sm.procedures || [])];
}

// ── Step list renderer (HTML) ─────────────────────────────────────────────────

/** An action's or subscription's steps, with the endpoints its calls name linked. */
function renderStepsHtml(steps, sm, machine) {
  return stepsHtml(steps, { procedures: allProcedures(machine, sm), callTarget: targetOf });
}

/** The endpoint a call step calls, in the API reference, when the set declares it. */
let targetOf = () => null;


// ── Domain detail page ────────────────────────────────────────────────────────

/**
 * Write one domain's HTML page.
 *
 * @param {ReturnType<import('./walk.js').stateMachineView>} sm - The domain to render
 * @param {string} outputDir
 * @param {object} eventIndex - From buildEventIndex
 * @param {ReturnType<import('./walk.js').stateMachineView>[]} allStateMachines -
 *   Every domain, for the nav and cross-domain links
 * @param {Map<string, {path: string, method: string, file: string|null}>} [endpointIndex] - From
 *   `extract(docs, 'relationships')`
 * @param {ReturnType<import('../lib/event-senders.js').eventSenders>} [senderOf] - Who sends each event
 * @param {(steps: object[], domain: string, object: string) => { type: string, via?: { label: string, href: string } }[]} [stepEmits] -
 *   What steps publish: their own emits, and through `via`, the events of the endpoints they call
 * @param {ReturnType<import('../lib/event-senders.js').callTargets>} [callTargetOf] - The endpoint a call step calls
 */
export function generateHtml(sm, outputDir, eventIndex, allStateMachines, endpointIndex = null, senderOf = () => null, stepEmits = () => [], callTargetOf = () => null) {
  targetOf = callTargetOf;
  mkdirSync(outputDir, { recursive: true });
  const allDomains = allStateMachines.map(s => s.domain);

  // Each machine's parts the page has, for its menu.
  const partsOf = new Map();
  const sections = sm.machines.map(machine => {
    const id = `machine-${machine.object.toLowerCase()}`;
    const anchor = ` id="${id}"`;

    // States section
    const stateRows = (machine.states || []).map(s => {
      const c = stateColor(s.id);
      const badge = `<span style="font-size:11px;font-weight:700;padding:2px 9px;border-radius:100px;border:1px solid ${c.border};background:${c.bg};color:${c.text};white-space:nowrap;">${s.id}</span>`;
      const sla = s.slaClock
        ? `<span style="font-size:11px;color:${s.slaClock === 'running' ? COLORS.deepGreen : COLORS.textLight};">${s.slaClock}</span>`
        : '';
      return `<tr>
        <td style="width:1%;white-space:nowrap;">${badge}</td>
        <td style="font-size:12px;color:${COLORS.text};">${s.description || ''}</td>
        <td style="width:1%;white-space:nowrap;text-align:center;">${sla}</td>
      </tr>`;
    }).join('');
    const statesHtml = `<h4 id="${id}-states" style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${COLORS.textLight};margin-bottom:0.625rem;">States</h4>
      <div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:6px;overflow:hidden;margin-bottom:0.5rem;">
        <table>
          <thead><tr>
            <th>State</th><th>Description</th><th style="text-align:center;">SLA clock</th>
          </tr></thead>
          <tbody>${stateRows}</tbody>
        </table>
      </div>`;

    // Actions table
    const actionsHtml = (machine.actions || []).length ? (() => {
      const rows = machine.actions.map(op => {
        const desc = op.description ? stripRpcPrefix(op.description) || op.description : '';
        const actors = humanActors(getActors(op.guards));
        const transition = transitionHtml(op.transition);
        const steps = renderStepsHtml(op.steps, sm, machine, eventIndex, allStateMachines);
        let apiLinkHtml = '';
        const endpointInfo = endpointIndex?.get(`state-machine-action:${sm.domain}:${machine.object}:${op.id}`);
        if (endpointInfo?.domain) {
          const { domain, path, method } = endpointInfo;
          // The API reference has a page per domain, with all of its APIs.
          apiLinkHtml = ' ' + apiReferenceLink(`../api-reference/${domain}.html#${apiEndpointSlug(method, path)}`, 'API →', '', 'View API endpoint');
        }
        return `<tr id="${actionAnchor(machine.object, op.id)}">
          <td><strong style="color:${COLORS.darkBlue};">${op.id}</strong>${apiLinkHtml}${desc ? `<br><span style="font-size:12px;color:${COLORS.textLight};">${desc}</span>` : ''}</td>
          <td style="white-space:nowrap;">${actors ? `<span style="font-size:12px;">${actors}</span>` : ''}</td>
          <td>${transition}</td>
          <td>${steps}</td>
        </tr>`;
      }).join('');
      return `<h4 id="${id}-actions" style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${COLORS.textLight};margin:1.5rem 0 0.625rem;">Actions</h4>
        <div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:6px;overflow:hidden;">
          <table>
            <thead><tr>
              <th>Action</th><th>Actors</th><th>Transition</th><th>Steps</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    })() : '';

    // Events table
    const eventsHtml = (machine.on || []).length ? (() => {
      const rows = machine.on.map(sub => {
        const sender = senderOf(sub.type);
        const senderHtml = sender?.href
          ? `<span style="font-size:11px;color:${COLORS.textLight};">${sender.kind}:</span><br><a href="${esc(sender.href)}">${sender.label}</a>`
          : sender ? `<span style="font-size:12px;">${sender.label}</span>`
          : '<span style="color:#999;font-size:11px;">nothing in these contracts</span>';
        const steps = renderStepsHtml(sub.steps, sm, machine, eventIndex, allStateMachines);
        return `<tr id="${subscriptionAnchor(machine.object, sub.type)}">
          <td>${eventChip(sub.type)}</td>
          <td>${senderHtml}</td>
          <td>${steps}</td>
        </tr>`;
      }).join('');
      return `<h4 id="${id}-received" style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${COLORS.textLight};margin:1.5rem 0 0.625rem;">Events received</h4>
        <div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:6px;overflow:hidden;">
          <table style="table-layout:fixed;">
            <colgroup>
              <col style="width:30%">
              <col style="width:20%">
              <col style="width:50%">
            </colgroup>
            <thead><tr>
              <th>Event</th><th>Sent by</th><th>Handler steps</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    })() : '';

    // Publishes: every event the machine's actions and subscriptions emit,
    // each with what emits it, linked to that row.
    const publishers = new Map();
    const publishedBy = (steps, html) => {
      const seen = new Set();
      for (const { type, via } of stepEmits(steps, sm.domain, machine.object)) {
        const entry = via ? `${html}, through <a href="${esc(via.href)}"><code style="color:${COLORS.midBlue};">${esc(via.label)}</code></a>` : html;
        if (seen.has(type + entry)) continue;
        seen.add(type + entry);
        publishers.set(type, [...(publishers.get(type) ?? []), entry]);
      }
    };
    for (const op of machine.actions || []) publishedBy(op.steps, `<a href="#${actionAnchor(machine.object, op.id)}">${esc(op.id)}</a>`);
    for (const sub of machine.on || []) publishedBy(sub.steps, `<a href="#${subscriptionAnchor(machine.object, sub.type)}">on <code>${esc(sub.type)}</code></a>`);
    const publishesHtml = publishers.size ? `<h4 id="${id}-sent" style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${COLORS.textLight};margin:1.5rem 0 0.625rem;">Events sent</h4>
        <div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:6px;overflow:hidden;">
          <table style="table-layout:fixed;">
            <colgroup><col style="width:50%"><col style="width:50%"></colgroup>
            <thead><tr><th>Event</th><th>Sent by</th></tr></thead>
            <tbody>${[...publishers.keys()].sort().map((type) => `<tr>
              <td>${eventChip(type)}</td>
              <td style="font-size:12px;">${publishers.get(type).join('<br>')}</td>
            </tr>`).join('')}</tbody>
          </table>
        </div>` : '';

    partsOf.set(id, [
      ['States', 'states'],
      ...(actionsHtml ? [['Actions', 'actions']] : []),
      ...(eventsHtml ? [['Events received', 'received']] : []),
      ...(publishesHtml ? [['Events sent', 'sent']] : []),
    ]);
    return `<section${anchor} style="margin-bottom:2.5rem;">
      <h2 style="font-size:1.125rem;font-weight:800;color:${COLORS.darkBlue};padding-bottom:0.5rem;border-bottom:2px solid ${COLORS.paleBlue};margin-bottom:1rem;">${machine.object}</h2>
      ${statesHtml}
      ${actionsHtml}
      ${eventsHtml}
      ${publishesHtml}
    </section>`;
  }).join('');

  // Each machine and its parts, in the order the page has them.
  const navHtml = sm.machines.map((machine) => {
    const id = `machine-${machine.object.toLowerCase()}`;
    return `<div class="nav-section"><a class="nav-link" href="#${id}" style="font-weight:700;color:white;">${esc(machine.object)}</a>${partsOf.get(id).map(([label, part]) =>
      `<a class="nav-link" href="#${id}-${part}" style="padding-left:1.5rem;">${label}</a>`).join('')}</div>`;
  }).join('');
  const machines = sm.machines.length;
  // A context's page: its tabs say where it is, and end with its count.
  const contextEnd = `${machines} state machine${machines !== 1 ? 's' : ''}`;

  const html = twoColumnPage({
    title: `${titleCase(sm.domain)} — State Machine Docs`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd,
    navHtml,
    mainHtml: `<div style="max-width:960px;">${sections}</div>`,
    navSearch: true,
    navWidth: 220,
    extraStyle: `${CONTENT_STYLE}\n    #content { font-size: 14px; line-height: 1.6; }`,
  });
  writeFileSync(path.join(outputDir, `${sm.domain}.html`), html);
  console.error(`  wrote ${sm.domain}.html`);
}
