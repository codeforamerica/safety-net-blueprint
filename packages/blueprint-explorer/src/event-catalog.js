#!/usr/bin/env node
/**
 * Event Catalog build
 *
 * Generates event-catalog/index.html — a card per domain, listing the
 * resources its events are about — and a page per domain, laid out like the
 * API reference: each event is a row that opens to who publishes it and who
 * subscribes to it, linked to the action, endpoint or subscription on its own
 * page, beside its example. The catalog documents; an event is caused where it
 * really is — by the call that publishes it, tried in the API reference, which shows what
 * happened — or, for one only an outside party publishes, by a stub in the
 * control panel.
 *
 * Events are read from the AsyncAPI documents, which carry each message's
 * example; who publishes them and who subscribes, from the state machines. Only
 * the documents reached over no protocol of their own are: an events document
 * declares no servers, since the event bus carries it. One reached over a
 * protocol of its own isn't events, and isn't listed.
 */

import { readdirSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { buildEventIndex } from './contract-nav.js';
import { eventsOf, stateMachinesOf } from './lib/events.js';
import { COLORS } from './lib/theme.js';
import { esc as h, titleCase, subscriptionAnchor } from './lib/html.js';
import { eventSenders, pathLabel } from './lib/event-senders.js';
import { twoColumnPage, CONTENT_STYLE } from './lib/layout.js';
import { OPERATION_STYLE, OPERATION_SCRIPT } from './lib/operation-page.js';
import { NEEDS_ENVIRONMENTS } from './lib/environment-script.js';

const SM_DOCS = '../state-machine-docs';

const link = (href, label) => `<a href="${h(href)}">${label}</a>`;
const labeled = (kind, html) => `<span class="who-kind">${kind}:</span> ${html}`;
/** A machine subscribed to an event, linked to its subscription row. */
const subscriberLink = (type) => (sub) => labeled('State machine',
  link(`${SM_DOCS}/${sub.domain}.html#${subscriptionAnchor(sub.object, type)}`, pathLabel(titleCase(sub.domain), sub.object)));
const none = '<span style="color:#999;font-size:11px;">none</span>';

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
const outputDir = join(contentDir, 'event-catalog');
const { name: projectName } = config;
mkdirSync(outputDir, { recursive: true });
readdirSync(outputDir).filter(f => f.endsWith('.html')).forEach(f => rmSync(join(outputDir, f)));

// ── Load contracts ────────────────────────────────────────────────────────────

const eventIndex = buildEventIndex(stateMachinesOf(docs));
const asyncapis = docs.filter((doc) => doc.type === 'asyncapi');
const events = eventsOf(asyncapis);

/**
 * The events something outside the contracts sends, such as a running
 * adapter: an AsyncAPI document marked external whose send operations name
 * another document's event channels. Event type → the sender's title.
 */
const externalSenders = new Map();
for (const doc of asyncapis) {
  const content = doc.content ?? {};
  if (content['x-relationship']?.type !== 'external') continue;
  for (const operation of Object.values(content.operations ?? {})) {
    if (operation?.action !== 'send') continue;
    const key = String(operation.channel?.$ref ?? '').split('/').pop();
    const ref = String(content.channels?.[key]?.$ref ?? '');
    const type = ref.includes('#/channels/') ? ref.slice(ref.indexOf('#/channels/') + '#/channels/'.length).replace(/~1/g, '/').replace(/~0/g, '~') : null;
    if (type) externalSenders.set(type, { title: content.info?.title ?? doc.relativePath, file: doc.relativePath });
  }
}

const senderOf = eventSenders(eventIndex, docs.filter((doc) => doc.type === 'openapi'));

// Only where calls can be sent: removed without environments (lib/environment-script.js).
const tryThere = `<p class="how" ${NEEDS_ENVIRONMENTS}>To see it sent, try that call: what happened lists this event.</p>`;

/** Who publishes an event, linked to the action or endpoint that publishes it, and how to cause it. */
const publishedBy = (type) => {
  const external = externalSenders.get(type);
  if (external) {
    return `${h(external.title)}, which sends it to report what it did (<code>${h(external.file.split('/').pop())}</code>).`;
  }
  const sender = senderOf(type);
  if (sender?.kind === 'timer') return sender.label;
  if (sender) return labeled(sender.kind, link(sender.href, sender.label)) + tryThere;
  if (type.startsWith('platform.timer.')) return 'A state machine asking for, or cancelling, a timer';
  return null;
};
/** The machines subscribed to an event; a timer request or cancellation, the timer service. */
const subscribersOf = (type) => (eventIndex.subscribers[type] ?? []).map(subscriberLink(type)).join('<br>')
  || (/^platform\.timer\.(requested|cancelled)$/.test(type) ? 'The timer service' : none);

// ── Index page: every event, one row each, with a menu of the contexts ──────

const allTypes = [...new Set([...events.keys(), ...Object.keys(eventIndex.emitters), ...Object.keys(eventIndex.subscribers)])].sort();
const domains = [...new Set([...events.values()].map((event) => event.domain))].sort();
// Grouped by what the event is about: intake.application.created → application.
const groupOf = (type) => type.split('.').length > 2 ? type.split('.')[1] : 'other';
const groupLabel = (group) => group.replace(/[_-]/g, ' ');
const sentBy = (domain) => [...events.values()].filter((event) => event.domain === domain).sort((a, b) => a.type.localeCompare(b.type));

const indexNav = domains.map((domain) => {
  const domainEvents = sentBy(domain);
  const groups = [...new Set(domainEvents.map((event) => groupOf(event.type)))].sort((a, b) => groupLabel(a).localeCompare(groupLabel(b)));
  return `<div class="nav-section">
      <a class="nav-link" href="${h(domain)}.html" style="font-weight:700;color:white;">${h(titleCase(domain))}</a>
      ${groups.map((group) => `<a class="nav-link" href="${h(domain)}.html#event-${h(domainEvents.find((event) => groupOf(event.type) === group).type)}" style="padding-left:1.5rem;">${h(groupLabel(group))}</a>`).join('')}
    </div>`;
}).join('');

// A heading row for each context that sends them, then its events.
const indexRows = domains.flatMap((domain) => [
  `<tr><th colspan="2" style="background:${COLORS.paleBlue};"><a href="${h(domain)}.html">${h(titleCase(domain))}</a></th></tr>`,
  ...sentBy(domain).map((event) => `<tr>
      <td style="white-space:nowrap;"><a href="${h(domain)}.html#event-${h(event.type)}"><code>${h(event.type)}</code></a></td>
      <td>${h(event.summary)}</td>
    </tr>`),
]).join('');

const undefinedEvents = allTypes.filter((type) => !events.has(type) && !eventIndex.emitters[type]);
const orphanSection = undefinedEvents.length ? `
  <h2 style="font-size:1rem;font-weight:700;color:${COLORS.darkBlue};margin:2.5rem 0 0.5rem;">Received but never sent</h2>
  <p style="font-size:13px;color:#666;margin-bottom:0.75rem;">A state machine receives these, but no document or state machine sends them.</p>
  <ul style="font-size:13px;color:#666;padding-left:1.25rem;">
    ${undefinedEvents.map((type) => `<li><code>${h(type)}</code></li>`).join('')}
  </ul>` : '';

writeFileSync(join(outputDir, 'index.html'), twoColumnPage({
  title: `${projectName} — Events`,
  breadcrumbs: [],
  headerHtml: `<div style="background:${COLORS.darkBlue};color:${COLORS.white};padding:0.75rem 1.25rem 0.9rem;">
    <span style="font-size:1.1rem;font-weight:800;">Events</span>
    <span style="font-size:13px;color:rgba(255,255,255,0.7);margin-left:0.75rem;">Every event, by the context that sends it. Each opens what it carries, who sends it and who receives it.</span>
  </div>`,
  navHtml: indexNav,
  mainHtml: `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;"><table>
      <thead><tr><th>Event</th><th>What it says</th></tr></thead>
      <tbody>${indexRows}</tbody></table></div>${orphanSection}`,
  navWidth: 240,
  extraStyle: `${CONTENT_STYLE}\n    #content { font-size: 14px; line-height: 1.5; }`,
}), 'utf8');
console.error('  wrote event-catalog/index.html');

// ── A page per domain: each event, and Try it ─────────────────────────────────

for (const domain of domains) {
  const domainEvents = [...events.values()].filter((event) => event.domain === domain).sort((a, b) => a.type.localeCompare(b.type));
  const groups = [...new Set(domainEvents.map((event) => groupOf(event.type)))];

  const navHtml = groups.map((group) => `<div class="nav-section">
    <div class="nav-section-label">${h(groupLabel(group))}</div>
    ${domainEvents.filter((event) => groupOf(event.type) === group).map((event) => `<a href="#event-${h(event.type)}" class="nav-link nav-op" title="${h(event.summary)}">
      <span class="nav-op-path">${h(event.type.split('.').slice(groupOf(event.type) === 'other' ? 1 : 2).join('.'))}</span>
    </a>`).join('')}
  </div>`).join('');

  const rowsHtml = domainEvents.map((event) => {
    const sender = publishedBy(event.type);
    return `<div id="event-${h(event.type)}" class="content-item op-post" style="border:1px solid ${COLORS.sandDark};border-radius:6px;margin-bottom:6px;overflow:hidden;">
  <details>
    <summary class="op-row" style="display:flex;align-items:center;gap:10px;padding:7px 12px;cursor:pointer;list-style:none;user-select:none;">
      <span style="font-size:10px;color:#aaa;width:10px;flex-shrink:0;" class="chevron">▶</span>
      <span class="op-line">
        <code class="op-path">${h(event.type)}</code>
        ${event.summary ? `<span class="op-name">${h(event.summary)}</span>` : ''}
      </span>
      <a href="#event-${h(event.type)}" class="permalink" title="Link to this event">#</a>
    </summary>
    <div class="op-body">
      <div class="op-docs">
        <div class="op-section"><h4 class="op-h">Sent by</h4><div>${sender ?? none}</div></div>
        <div class="op-section"><h4 class="op-h">Received by</h4><div>${subscribersOf(event.type)}</div></div>
        <div class="op-section"><h4 class="op-h">Defined in</h4><code style="font-size:11.5px;">${h(event.file ?? '')}</code></div>
      </div>
      <aside class="op-side">${event.example ? `<h4 class="op-h">Example</h4><pre class="event-example">${h(JSON.stringify(event.example, null, 2))}</pre>` : ''}</aside>
    </div>
  </details>
</div>`;
  }).join('');

  // A context's page: its tabs say where it is, and end with its count.
  const contextEnd = `${domainEvents.length} event${domainEvents.length !== 1 ? 's' : ''}`;

  const page = twoColumnPage({
    title: `${projectName} — ${titleCase(domain)} events`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd,
    navHtml,
    mainHtml: rowsHtml,
    navWidth: 260,
    navSearch: true,
    extraStyle: `${OPERATION_STYLE}
  .op-docs a { color: ${COLORS.midBlue}; text-decoration: none; }
  .op-docs .who-kind { color: ${COLORS.textLight}; }
  .op-docs .how { margin-top: 4px; font-size: 12px; color: ${COLORS.textLight}; }
  .event-example { margin: 0; padding: 10px 12px; background: #1e1b3a; color: #e8e6ff; border-radius: 6px; font-size: 11.5px; overflow: auto; max-height: 28rem; }
  .op-docs a:hover { text-decoration: underline; }`,
  });
  const withNav = page.replace('</body>', () => `<script>${OPERATION_SCRIPT}</script>\n</body>`);
  writeFileSync(join(outputDir, `${domain}.html`), withNav, 'utf8');
  console.error(`  wrote event-catalog/${domain}.html`);
}
} // end build()
