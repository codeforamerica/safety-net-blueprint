/**
 * A state machine's logic in words, as HTML: its states as badges, a
 * transition, a guard's condition and the steps an action or subscription
 * runs.
 *
 * Shared by the API reference's resource pages (api-reference.js), built in
 * Node, and by Activity's "What ran" (try-it/what-ran.js), in the page, so both say the
 * same thing the same way. Steps are the normalized ones `Doc.model` gives.
 */

import { COLORS } from '../lib/theme.js';
import { esc, eventCatalogHref } from '../lib/html.js';
import { branchSteps, matchCases, forEachBody } from './walk.js';
import { words } from '../lib/names.js';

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
  return `<span style="display:inline-block;font-size:var(--text-xs);font-weight:700;letter-spacing:0.04em;` +
    `padding:2px 8px;border-radius:100px;border:1px solid ${c.border};` +
    `background:${c.bg};color:${c.text};">${stateId}</span>`;
}

/** `recording or paused → closed`, as badges; "no state change" for an in-place one. */
export function transitionHtml(transition) {
  const froms = Array.isArray(transition?.from) ? transition.from
    : transition?.from ? [transition.from] : [];
  if (transition?.to) {
    return `<span style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:3px;">${froms.length ? froms.map(f => stateBadge(f)).join('<span style="color:#aaa;font-size:var(--text-xs);">or</span>') + '<span style="color:#aaa;padding:0 2px;">→</span>' : ''}${stateBadge(transition.to)}</span>`;
  }
  return transition ? '<span style="color:#999;font-size:var(--text-xs);">no state change</span>' : '';
}

/**
 * A value as the steps say it: a reference to a field in words, whose it is
 * then its name, `$caller.id` → the caller's `id`; anything else as written.
 */
function valueHtml(value, noun) {
  if (typeof value !== 'string' || !value.startsWith('$')) return `<code>${esc(typeof value === 'string' ? value : JSON.stringify(value))}</code>`;
  const [root, ...rest] = value.slice(1).split('.');
  let field = rest.join('.');
  let whose = { caller: "the caller's", object: `the ${noun}'s`, request: "the request's", now: 'now' }[root];
  if (root === 'this') {
    whose = "the event's";
    if (field.startsWith('data.')) field = field.slice('data.'.length);
  }
  whose ??= `the ${words(root)}'s`;
  return field ? `${whose} <code>${esc(field)}</code>` : whose;
}

/**
 * A condition in words where it's one of the plain kinds, else as written:
 * `transcriptId == null` → there's no transcript id; `has(this.data.reason)`
 * → the event names `reason`.
 */
export function conditionHtml(expr, noun = 'record') {
  const c = String(expr).trim();
  let m = /^(\w+) (==|!=) null$/.exec(c);
  if (m) {
    const w = words(m[1]);
    return `there's ${m[2] === '==' ? 'no' : /^[aeiou]/.test(w) ? 'an' : 'a'} ${esc(w)}`;
  }
  m = /^(!?)has\(this\.data\.(\w+)\)$/.exec(c);
  if (m) return `the event ${m[1] ? "doesn't name" : 'names'} <code>${esc(m[2])}</code>`;
  m = /^this\.data\.(\w+) (==|!=) "([^"]*)"$/.exec(c);
  if (m) return `the event's <code>${esc(m[1])}</code> ${m[2] === '==' ? 'is' : "isn't"} <code>${esc(m[3])}</code>`;
  m = /^this\.data\.(\w+) (==|!=) (\w+)\.(\w+)$/.exec(c);
  if (m && m[1] === m[4]) return `the event's <code>${esc(m[1])}</code> ${m[2] === '==' ? 'is' : "isn't"} the ${esc(words(m[3]))}'s`;
  m = /^(!?)has\((object|request)\.(\w+)\)$/.exec(c);
  if (m) return `the ${m[2] === 'object' ? esc(noun) : 'request'} ${m[1] ? "doesn't name" : 'names'} <code>${esc(m[3])}</code>`;
  return `<code>${esc(c)}</code>`;
}

/** An event type, linked to its row in the API reference, or its entry in the event catalog. */
export const eventChip = (type, href = eventCatalogHref(type)) => `<a href="${esc(href)}"><code>${esc(type).replaceAll('.', '.<wbr>')}</code></a>`;

/**
 * The words for steps the service handles itself, which an app calling the
 * API neither does nor sees: folded together where they come, here and on the
 * Scenarios page.
 */
export const INTERNAL_STEPS = {
  label: (count) => `${count} internal step${count === 1 ? '' : 's'}`,
  /** What the marker says while its steps show: what clicking it does. */
  hide: (count) => (count === 1 ? 'Hide this step' : `Hide these ${count} steps`),
  /** The marker's words for both states; the page's CSS shows the one for its state. */
  html: (count) => `<span class="when-shut">${INTERNAL_STEPS.label(count)}</span><span class="when-open">${INTERNAL_STEPS.hide(count)}</span>`,
  title: "Steps the service handles itself. An app calling the API doesn't see them.",
};

/**
 * The steps, as a list of sentences, as the mockup says them: "Sets `field`
 * to the caller's `id`.", "Calls Create a transcript `POST /transcripts` with
 * `profileId`.", "Sends `transcription.session.connecting`.". A step behind
 * the scenes — a call to the adapter or a procedure, or an event another
 * domain hears, such as the scheduler's — folds with those next to it into
 * "N internal steps" (INTERNAL_STEPS).
 *
 * @param {object[]} steps - Normalized steps
 * @param {{ procedures?: object[], eventHref?: (type: string) => string,
 *   callTarget?: (request: object) => { href: string|null, label: string, summary?: string, adapter?: boolean } | null,
 *   noun?: string, domain?: string }} [options] - The procedures a `call` step
 *   can name; where an event type links; where a call's endpoint links, if
 *   anywhere; the record the steps act on, in words; and its domain
 * @returns {string} HTML, empty for no steps
 */
export function stepsHtml(steps, { procedures = [], eventHref = eventCatalogHref, callTarget = () => null, noun = 'record', domain = null } = {}) {
  if (!steps?.length) return '';
  /** A call's body fields, and where each value comes from when it isn't the field of the same name. */
  const withHtml = (request) => {
    const body = request?.requestBody?.payload ?? request?.requestBody;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return '';
    const one = ([name, value]) => {
      if (value == null || typeof value === 'object' || (typeof value === 'string' && value.startsWith('$') && value.split('.').pop() === name)) return `<code>${esc(name)}</code>`;
      if (typeof value === 'string' && value.startsWith('$')) return `<code>${esc(name)}</code> from ${valueHtml(value, noun)}`;
      return `<code>${esc(name)}</code> set to <code>${esc(String(value))}</code>`;
    };
    const fields = Object.entries(body);
    return fields.length ? ` with ${fields.map(one).join(', ')}` : '';
  };
  /** One step: its sentence, and whether it's internal. */
  const line = (step) => {
    switch (step.kind) {
      case 'set':
        return [`Sets <code>${esc(step.field)}</code> to ${valueHtml(step.value, noun)}.`, false];
      case 'emit': {
        const type = step.type ?? step.event;
        return [`Sends ${eventChip(type, eventHref(type))}.`, Boolean(domain) && !String(type).startsWith(`${domain}.`)];
      }
      case 'fail':
        return [`Refuses with <code>${esc(String(step.status ?? ''))}</code>${step.message ? `: ${esc(step.message)}` : '.'}`, false];
      case 'call': {
        if (step.procedure) {
          const procedure = procedures.find((p) => p.id === step.procedure);
          return [esc(procedure?.description?.trim().replace(/\s+/g, ' ') || step.procedure), true];
        }
        const target = callTarget(step.request);
        const withs = withHtml(step.request);
        if (target?.adapter) return [`Calls the adapter: ${esc(target.summary ?? target.label)}${withs}.`, true];
        if (target?.href) return [`Calls <a href="${esc(target.href)}">${esc(target.summary ?? target.label)}</a> <span class="callpath">${esc(target.label)}</span>${withs}.`, false];
        const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].find((m) => step.request?.[m]);
        return [`Calls <code>${esc(target?.label ?? (method ? `${method} ${step.request[method]}` : step.request?.operationId ?? ''))}</code>${withs}.`, false];
      }
      default:
        return [`<code>${esc(step.kind)}</code>`, false];
    }
  };
  const list = (items) => {
    const out = [];
    let held = [];
    const fold = () => {
      if (!held.length) return;
      out.push(`<li class="hgroup"><details><summary class="hidden-steps" title="${esc(INTERNAL_STEPS.title)}">${INTERNAL_STEPS.html(held.length)}</summary><ul class="does">${held.join('')}</ul></details></li>`);
      held = [];
    };
    for (const step of items ?? []) {
      if (step.kind === 'if') {
        fold();
        out.push(`<li>If ${conditionHtml(step.condition, noun)}:${list(branchSteps(step, 'then'))}</li>`);
        const otherwise = branchSteps(step, 'else');
        if (otherwise.length) out.push(`<li>Otherwise:${list(otherwise)}</li>`);
        continue;
      }
      if (step.kind === 'match') {
        fold();
        out.push(`<li>Depending on ${conditionHtml(step.on, noun)}:<ul class="does">${matchCases(step).map(([value, caseSteps]) => `<li>When <code>${esc(value)}</code>:${list(caseSteps)}</li>`).join('')}</ul></li>`);
        continue;
      }
      if (step.kind === 'forEach') {
        fold();
        out.push(`<li>For each of ${step.in ? `<code>${esc(step.in)}</code>` : 'them'}:${list(forEachBody(step))}</li>`);
        continue;
      }
      let [sentence, behind] = line(step);
      const caught = (step.children ?? []).find((child) => child.kind === 'catch');
      // A catch's steps run instead of the ones after the call.
      if (caught) sentence += ` If that fails, it skips the rest${caught.to ? `, ends in <b>${esc(caught.to)}</b>,` : ''} and:${list(caught.children)}`;
      if (behind) held.push(`<li class="behind">${sentence}</li>`);
      else { fold(); out.push(`<li>${sentence}</li>`); }
    }
    fold();
    return `<ul class="does">${out.join('')}</ul>`;
  };
  return list(steps);
}

/** The styles stepsHtml needs, as the mockup has them. */
export const STEPS_CSS = `
ul.does { margin: .3rem 0 .6rem; padding-left: 1.1rem; font-size: var(--text); }
ul.does ul.does { margin: .2rem 0; }
ul.does li { margin: .2rem 0; }
ul.does li.hgroup { list-style: none; margin-left: -1.1rem; }
ul.does li.behind { color: var(--muted); }
ul.does summary.hidden-steps { display: inline-block; margin: .2rem 0; padding: .2rem .5rem; font-size: var(--text-sm); font-weight: 600; color: var(--accent); background: #eef4fb; border: 1px solid #b9d2ef; border-radius: 4px; cursor: pointer; list-style: none; }
ul.does summary.hidden-steps::-webkit-details-marker { display: none; }
ul.does summary.hidden-steps::before { content: '+ '; }
ul.does details[open] > summary.hidden-steps::before { content: '− '; }
ul.does details:not([open]) > summary.hidden-steps .when-open,
ul.does details[open] > summary.hidden-steps .when-shut { display: none; }
.callpath { font-family: var(--font-mono); font-size: var(--code-sm); color: var(--faint); }
ul.does a { color: var(--accent); text-decoration: none; }
ul.does a:hover { text-decoration: underline; }
`;
