/**
 * A state machine's logic in words, as HTML: its states as badges, a
 * transition, a guard's condition and the steps an action or subscription
 * runs.
 *
 * Shared by the state machine docs (generate-html.js), built in Node, and by
 * Activity's "What ran" (try-it/what-ran.js), in the page, so both say the
 * same thing the same way. Steps are the normalized ones `Doc.model` gives.
 */

import { COLORS } from '../lib/theme.js';
import { esc, eventCatalogHref } from '../lib/html.js';
import { branchSteps, matchCases, forEachBody } from './walk.js';

/** Semantic state coloring. */
export function stateColor(stateId) {
  const green  = ['approved', 'completed', 'satisfied', 'waived', 'active'];
  const red    = ['denied', 'ineligible', 'cannot_verify', 'rejected'];
  const yellow = ['pending', 'pending_approval', 'escalated', 'inconclusive',
                  'awaiting_client', 'awaiting_verification', 'pending_review',
                  'in_progress', 'under_review', 'submitted'];
  const grey   = ['draft', 'closed', 'withdrawn', 'cancelled'];

  if (green.some(s => stateId.includes(s)))  return { bg: COLORS.lightGreen,  text: COLORS.deepGreen,  border: '#b2e8e2' };
  if (red.some(s => stateId.includes(s)))    return { bg: COLORS.lightRed,    text: COLORS.richRed,    border: '#f0b0b5' };
  if (yellow.some(s => stateId.includes(s))) return { bg: COLORS.lightYellow, text: '#8a5a00',         border: '#ffd280' };
  if (grey.some(s => stateId.includes(s)))   return { bg: COLORS.sandMid,     text: '#5a5050',         border: COLORS.sandDark };
  return { bg: COLORS.paleBlue, text: COLORS.midBlue, border: COLORS.lightBlue };
}

export function stateBadge(stateId) {
  const c = stateColor(stateId);
  return `<span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.04em;` +
    `padding:2px 8px;border-radius:100px;border:1px solid ${c.border};` +
    `background:${c.bg};color:${c.text};">${stateId}</span>`;
}

/** `recording or paused → closed`, as badges; "no state change" for an in-place one. */
export function transitionHtml(transition) {
  const froms = Array.isArray(transition?.from) ? transition.from
    : transition?.from ? [transition.from] : [];
  if (transition?.to) {
    return `<span style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:3px;">${froms.length ? froms.map(f => stateBadge(f)).join('<span style="color:#aaa;font-size:10px;">or</span>') + '<span style="color:#aaa;padding:0 2px;">→</span>' : ''}${stateBadge(transition.to)}</span>`;
  }
  return transition ? '<span style="color:#999;font-size:11px;">no state change</span>' : '';
}

function stripEmitPrefix(desc) {
  if (!desc) return null;
  return desc.replace(/^Emit\s+[a-z_]+(?:\.[a-z_]+)*\s*[—\-–]+\s*/i, '').trim();
}

export function humanizeCondition(expr) {
  expr = String(expr).trim();
  if (expr.includes(' && ')) return expr.split(' && ').map(humanizeCondition).join(' and ');
  let m = expr.match(/^\$this\.data\.(\w+)$/);
  if (m) return m[1];
  m = expr.match(/^\$\w+\.(\w+)\s*==\s*null$/);
  if (m) return `${m[1]} is not set`;
  m = expr.match(/^\$\w+\.(\w+)\s*!=\s*null$/);
  if (m) return `${m[1]} is set`;
  m = expr.match(/^\$\w+\.(\w+)\s*==\s*"([^"]+)"$/);
  if (m) return `${m[1]} is "${m[2]}"`;
  if (expr.includes('.fields.exists(')) {
    const fields = [...expr.matchAll(/f\s*==\s*"([^"]+)"/g)].map(x => x[1]);
    if (fields.length) return fields.join(' or ') + ' was updated';
  }
  return expr.replace(/ == /g, ' is ').replace(/ != /g, ' is not ');
}

/** An event type, linked to its entry in the event catalog. */
export const eventChip = (type, href = eventCatalogHref(type)) => `<a href="${esc(href)}" style="font-family:var(--font-mono);font-size:12px;background:${COLORS.sandMid};padding:1px 5px;border-radius:3px;border:1px solid ${COLORS.sandDark};color:${COLORS.midBlue};text-decoration:none;">${esc(type).replaceAll('.', '.<wbr>')}</a>`;

/**
 * The steps, as a list.
 *
 * @param {object[]} steps - Normalized steps
 * @param {{ procedures?: object[], eventHref?: (type: string) => string,
 *   callTarget?: (request: object) => { href: string, label: string } | null }} [options] - The
 *   procedures a `call` step can name; where an event type links; and where a
 *   call's endpoint links, if anywhere
 * @returns {string} HTML, empty for no steps
 */
export function stepsHtml(steps, { procedures = [], eventHref = eventCatalogHref, callTarget = () => null } = {}) {
  if (!steps?.length) return '';
  /** The endpoint a call step calls, linked to it in the API reference when the set declares it. */
  const callLink = (request) => {
    const target = callTarget(request);
    if (target) return `<a href="${esc(target.href)}"><code style="color:${COLORS.midBlue};">${esc(target.label)}</code></a>`;
    const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].find((m) => request?.[m]);
    return `<code>${esc(method ? `${method} ${request[method]}` : request?.operationId ?? String(request ?? ''))}</code>`;
  };
  /**
   * A call step without a description, said as what it does: the endpoint or
   * operation it calls and the fields it sends.
   * `{ POST: 'intake/applications/$object.id/entries', requestBody: { payload: { kind, startedAt } } }`
   * → Call `POST intake/applications/$object.id/entries` with kind, startedAt.
   */
  const describeCall = (request) => {
    if (!request || typeof request !== 'object') return '';
    const body = request.requestBody?.payload ?? request.requestBody;
    const fields = body && typeof body === 'object' ? Object.keys(body) : [];
    return `Call ${callLink(request)}${fields.length ? ` with ${fields.map(esc).join(', ')}` : ''}`;
  };
  const collect = (list) => (list || []).map(step => {
    const raw = step.description?.trim().replace(/\n\s*/g, ' ') || '';

    switch (step.kind) {
      case 'set':
        return `<li>${raw ? `${raw} ` : ''}<code>sets ${step.field}</code></li>`;

      case 'emit': {
        const desc = stripEmitPrefix(raw) || raw;
        return `<li>Emit ${eventChip(step.type, eventHref(step.type))}${desc ? ` — ${desc}` : ''}</li>`;
      }

      case 'call': {
        if (step.procedure) {
          const proc = procedures.find(p => p.id === step.procedure);
          return `<li>${proc?.description?.trim().replace(/\n\s*/g, ' ') || step.procedure}</li>`;
        }
        // What the call is for, then the call itself.
        const said = raw || step.request?.description?.trim().replace(/\n\s*/g, ' ');
        return `<li>${said ? `${said} ${callLink(step.request)}` : describeCall(step.request)}</li>`;
      }

      case 'if': {
        const thenHtml = collect(branchSteps(step, 'then'));
        const otherwise = branchSteps(step, 'else');
        const elseHtml = otherwise.length ? collect(otherwise) : '';
        return `<li>If <code>${humanizeCondition(step.condition)}</code>:<ul style="margin:2px 0 0 14px;">${thenHtml}</ul>` +
          (elseHtml ? `<br>Else:<ul style="margin:2px 0 0 14px;">${elseHtml}</ul>` : '') + '</li>';
      }

      case 'match': {
        const branches = matchCases(step).map(([value, caseSteps]) =>
          `<li>When <code>${value}</code>:<ul style="margin:2px 0 0 14px;">${collect(caseSteps)}</ul></li>`
        ).join('');
        return `<li>Match on <code>${humanizeCondition(step.on)}</code>:<ul style="margin:2px 0 0 14px;">${branches}</ul></li>`;
      }

      case 'forEach': {
        const collection = step.in ? ` <code>${step.in}</code>` : '';
        return `<li>For each${collection}:<ul style="margin:2px 0 0 14px;">${collect(forEachBody(step))}</ul></li>`;
      }

      // Stop, refusing with the status and message given.
      case 'fail':
        return `<li>Refuse with ${esc(String(step.status ?? ''))}${step.message ? `: ${esc(step.message)}` : ''}</li>`;

      default:
        return '';
    }
  }).join('');
  return `<ul style="margin:4px 0 0 16px;font-size:12px;color:${COLORS.textLight};">${collect(steps)}</ul>`;
}
