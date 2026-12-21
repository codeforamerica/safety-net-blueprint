/**
 * Trying requests on an API reference page, sent to the mock running in the
 * page.
 *
 * The page renders as plain reference first. Its `mock/mock.js` and
 * `mock/contracts.js` load deferred, then this boots the mock in the
 * background, restoring the records earlier pages left (records.js).
 *
 * Beside each operation's docs, a column holds the request, ready to send
 * once the operation is open: a box for each parameter, path ids filled from
 * the records the mock holds, an Example list, and the operation's code
 * samples, which the docs show, filled in with the request
 * (lib/fill-sample.js), whose body is edited in place. Send sits under them,
 * and what comes back is the first of the response tabs, beside the
 * documented ones. Who is calling is one setting for the page, shown and
 * changed in any operation. The control panel (control-panel.js) shows the
 * page's mock and starts it over.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { loadResults, saveResults } from './records.js';
import { startMock } from './start-mock.js';
import { loggedFetch } from './activity.js';
import { tryView } from './try-view.js';
import { hostMock, mockChanged, showInActivity } from './control-panel.js';
import { combobox, COMBO_STYLE } from './combobox.js';
import { routingInUse, entryFor, destinationOf } from './routing.js';
import { inSandbox } from './environments.js';
import { signInPrompt, ADAPTER_STYLE } from './adapter-panel.js';
import { signIn, schemeFor } from './sign-in.js';
import { followedInto } from './references.js';
import { shellQuote } from '../lib/curl.js';
import { fillSample } from '../lib/fill-sample.js';

const ORIGIN = 'http://mock.invalid';
const MANAGED = new Set(['id', 'createdAt', 'updatedAt', 'status', '_links']);

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

/** The server prefix an OpenAPI document's paths hang off, as the mock serves them. */
const basePathOf = (doc) => doc.model.servers[0]?.base ?? '';

/**
 * The name of the ruleset an operation evaluates, when it is a rules
 * endpoint: the domain's rules document names the path. Null for any other
 * operation.
 */
const rulesetOf = (docs, op) => {
  const domain = op.doc.content?.info?.['x-domain'];
  const template = op.path.slice(basePathOf(op.doc).length);
  for (const doc of docs) {
    if (doc.content?.domain !== domain || !doc.content?.rulesets) continue;
    for (const [name, ruleset] of Object.entries(doc.content.rulesets)) {
      if (ruleset?.endpoint?.path === template) return name;
    }
  }
  return null;
};

const STREAM_MS = 3000;

/** What a streamed response sends in its first `ms`, after which it is closed. */
const firstOf = async (response, ms) => {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const stop = setTimeout(() => reader.cancel().catch(() => {}), ms);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
  } catch { /* closed */ }
  clearTimeout(stop);
  return text;
};

/**
 * The constant the generated client exports for a parameter's values: a
 * string enum its schema references by name, such as
 * `ApplicationReviewSections`. Null for any other parameter, or one whose
 * name can't be a variable.
 */
const enumConstantOf = (doc, param) => {
  const ref = param?.schema?.$ref;
  if (typeof ref !== 'string' || !ref.startsWith('#/components/schemas/') || !/^[A-Za-z_$][\w$]*$/.test(param.name)) return null;
  const schema = local(doc, param.schema);
  return schema?.type === 'string' && Array.isArray(schema.enum) && schema.enum.length
    ? { name: ref.split('/').pop(), values: schema.enum.map(String) }
    : null;
};

/** A `$ref`, followed into another document of the set when it points there. */
const followed = (doc, node, docs) => {
  const at = local(doc, node);
  return typeof at?.$ref === 'string' ? followedInto(doc, at.$ref, docs) : at;
};

/** A same-document `$ref`, followed; anything else as it is. */
const local = (doc, node) => (typeof node?.$ref === 'string' && node.$ref.startsWith('#/')
  ? node.$ref.slice(2).split('/').reduce((at, key) => at?.[key], doc.content) : node);

/**
 * The operation an element names, with its document, method and served path;
 * or, given `at`, the one at that method and served path.
 */
const operationFor = (docs, file, operationId, at = null) => {
  const doc = docs.find((d) => d.type === 'openapi' && d.relativePath === file);
  for (const [path, item] of Object.entries(doc?.content?.paths ?? {})) {
    for (const method of ['get', 'put', 'post', 'patch', 'delete']) {
      const found = at
        ? item?.[method] && method.toUpperCase() === at.method && basePathOf(doc) + path === at.path
        : item?.[method]?.operationId === operationId;
      if (found) {
        return { doc, method: method.toUpperCase(), path: basePathOf(doc) + path, operation: item[method], item };
      }
    }
  }
  return null;
};

/**
 * The fields a request schema accepts, through `allOf`, `oneOf`, `anyOf`
 * and same-document `$ref`s, leaving out read-only ones. A reference to
 * another document is passed over; null when no field is named.
 */
const fieldsOf = (doc, schema, seen = new Set()) => {
  const node = local(doc, schema);
  if (!node || typeof node !== 'object' || seen.has(node)) return null;
  seen.add(node);
  const names = new Set(Object.entries(node.properties ?? {})
    .filter(([, property]) => !local(doc, property)?.readOnly).map(([name]) => name));
  for (const part of [...(node.allOf ?? []), ...(node.oneOf ?? []), ...(node.anyOf ?? [])]) {
    for (const name of fieldsOf(doc, part, seen) ?? []) names.add(name);
  }
  return names.size ? names : null;
};

/** The schema an operation's success response is a record of, by name. */
const resourceOf = (op) => {
  for (const code of ['201', '200']) {
    const ref = op.operation.responses?.[code]?.content?.['application/json']?.schema?.$ref;
    if (typeof ref === 'string' && ref.startsWith('#/components/schemas/')) return ref.split('/').pop();
  }
  return null;
};

/** A record kept to what a request may send: no server-managed fields, only those the request names. */
const trimmed = (record, fields) => Object.fromEntries(Object.entries(record ?? {})
  .filter(([key]) => !MANAGED.has(key) && (!fields || fields.has(key))));

/** The JSON media type a request body is sent as, if it has one. */
const mediaTypeOf = (op) => Object.keys(op.operation.requestBody?.content ?? {}).find((type) => /[/+]json$/.test(type));

/**
 * The bodies a request can start with: the operation's own examples, then
 * each sample record of the resource it writes — from the mock data, or the
 * config catalog the mock is loaded from — kept to the fields the
 * request accepts, then the request schema's own example, then an empty
 * object. An update with no examples of its
 * own starts from the record its path names instead, fetched when it is
 * picked (`fromRecord`). A JSON Patch starts as an empty list of changes.
 */
const startingBodies = (docs, examples, op) => {
  const type = mediaTypeOf(op);
  const json = type && op.operation.requestBody.content[type];
  if (!json) return [];
  if (json.examples) {
    return Object.entries(json.examples).map(([name, example]) => ({ name: local(op.doc, example)?.summary ?? name, value: local(op.doc, example)?.value }));
  }
  if (json.example !== undefined) return [{ name: 'Example', value: json.example }];
  if (type === 'application/json-patch+json') return [{ name: 'Empty', value: [] }];
  // A rules endpoint: the ruleset's own examples, from its examples document.
  const ruleset = rulesetOf(docs, op);
  if (ruleset) {
    const domain = op.doc.content?.info?.['x-domain'];
    const declared = docs.flatMap((doc) => (doc.content?.domain === domain ? doc.content?.rulesets?.[ruleset]?.examples ?? [] : []));
    const listed = declared.filter((example) => example?.inputs).map((example, i) => ({ name: example.description ?? `Example ${i + 1}`, value: example.inputs }));
    if (listed.length) return [...listed, { name: 'Empty', value: {} }];
  }
  const fields = fieldsOf(op.doc, json.schema);
  if (op.method === 'PATCH' || op.method === 'PUT') return [{ name: 'The record', fromRecord: true, fields }];
  const resource = resourceOf(op);
  // A resource name is unique only within its context.
  const context = op.doc.content?.info?.['x-domain'];
  const samples = [
    ...(examples.records[context]?.[resource] ?? []).map((example) => ({ name: example.key, value: example.data })),
    ...(examples.config[context]?.[resource] ?? []).map((entry) => ({ name: entry.name ?? entry.id, value: entry })),
  ].map((sample) => ({ ...sample, value: trimmed(sample.value, fields) }))
    .filter((sample) => Object.keys(sample.value).length > 0);
  if (samples.length) return samples;
  // An action's request, such as request-credentials's, has no records to start
  // from; its schema may give an example.
  const schema = followed(op.doc, json.schema, docs);
  if (schema?.example !== undefined) return [{ name: 'Example', value: schema.example }];
  return [{ name: 'Empty', value: {} }];
};


const STYLE = `
  /* Two views of an operation. With Try it off, the doc view: the reference,
     and the call as code beside it; the means to send it go. */
  html:not([data-try-it="on"]) .try-params, html:not([data-try-it="on"]) .try-body,
  html:not([data-try-it="on"]) .try-code .foot, html:not([data-try-it="on"]) .resp-tab.sent,
  html:not([data-try-it="on"]) .try-docs { display: none; }
  /* With it on, the Try it view: one column the card's width, the request,
     Send and the response; the docs folded under its description, opened
     on asking; what it set off in the control panel. */
  html[data-try-it="on"] .trying .op-body { grid-template-columns: minmax(0, 1fr) !important; }
  html[data-try-it="on"] .trying:not(.docs-open) .op-docs > :not(.op-desc):not(.try-docs) { display: none; }
  html[data-try-it="on"] .trying:not(.docs-open) .resp-tab:not(.sent),
  html[data-try-it="on"] .trying:not(.docs-open) .resp-panel:not([data-resp="sent"]),
  html[data-try-it="on"] .trying:not(.docs-open) .responses-section:not(:has(.resp-tab.sent)) { display: none; }
  .try-docs { font: 600 12px system-ui, sans-serif; color: var(--color-primary); background: none; border: 0; padding: 4px 0; cursor: pointer; }
  .try-params .row { display: grid; grid-template-columns: minmax(7rem, auto) 1fr; gap: 8px; align-items: center; padding: 3px 0; }
  .try-params label { font: 600 12px monospace; color: #333; }
  .try-params label span { font: 400 11px sans-serif; color: #888; margin-left: 4px; }
  .try-params input, .try-body textarea, .try-body select { font: 12px monospace; padding: 4px 6px; border: 1px solid #c7c4ea; border-radius: 4px; width: 100%; box-sizing: border-box; background: #fff; }
  .try-body textarea { min-height: 9rem; resize: vertical; }
  .try-body .pick { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; font-size: 11px; color: #555; }
  .try-body .pick select { width: auto; max-width: 100%; min-width: 0; flex: 0 1 auto; }
  .try-code .foot { display: flex; justify-content: flex-end; padding: 6px 8px; background: #1e1b3a; border-top: 1px solid #2f2a5c; }
  .try-code .send { font: 600 12px sans-serif; padding: 4px 16px; border-radius: 4px; border: 0; background: #fff; color: var(--color-primary); cursor: pointer; }
  .try-code .send:disabled { opacity: .5; cursor: default; }
  .try-code .foot { gap: 8px; align-items: center; }
  .try-code .real { font: 600 11px system-ui, sans-serif; color: #fff; background: #b45309; padding: 2px 8px; border-radius: 3px; }
  .resp-tab.sent { font-family: sans-serif; }
  .resp-panel .sent-activity { margin: 2px 0 6px; font-size: 12px; color: #555; } .resp-panel .sent-activity a { color: var(--color-secondary); }
  .resp-panel .sent-status { font-weight: 700; } .resp-panel .sent-status.ok { color: #15803d; } .resp-panel .sent-status.bad { color: #b42318; }
  .resp-panel .sent-headers { margin: 4px 0 0; font: 11px monospace; color: #555; }
  .resp-panel .sent-headers div { white-space: pre-wrap; word-break: break-all; }
  .resp-panel pre.sent-body { margin: 6px 0 0; padding: 8px 10px; background: #fff; border: 1px solid #eee; border-radius: 4px; max-height: 22rem; overflow: auto; white-space: pre-wrap; font-size: 11px; }
  .try-params .caller-boxes { display: flex; gap: 6px; }
  .try-params .caller-boxes select { width: auto; }
`;

/**
 * @param {{ contracts: object, version: string, scope: string }} options
 */
export async function mountSendPanels({ contracts, version, scope }) {
  const holders = [...document.querySelectorAll('[data-try-op]')];
  if (!holders.length) return;
  document.head.append(Object.assign(el('style'), { textContent: STYLE + COMBO_STYLE + ADAPTER_STYLE }));
  // An operation's responses as its view has them: what was sent, in the Try
  // it view; the documented ones, in the doc view.
  const showAnswers = (holder) => {
    const asTried = trying();
    const section = holder.querySelector('.responses-section');
    const tab = section?.querySelector(asTried ? '.resp-tab.sent' : '.resp-tab:not(.sent)');
    if (tab && !tab.classList.contains('on')) tab.click();
  };
  // Try it turned off: bodies are read, not edited, and each operation shows
  // its documented responses again rather than what was sent.
  const trying = () => document.documentElement.dataset.tryIt === 'on';
  const followTryIt = () => {
    for (const body of document.querySelectorAll('.try-code .body-edit')) body.contentEditable = trying() ? 'plaintext-only' : 'false';
    for (const holder of document.querySelectorAll('[data-try-op]')) showAnswers(holder);
  };
  new MutationObserver(followTryIt).observe(document.documentElement, { attributes: true, attributeFilter: ['data-try-it'] });

  const docs = extract(contracts, 'docs');
  const examples = { records: extract(docs, 'examples'), config: {} };
  for (const { domain, catalogs } of extract(docs, 'config')) {
    for (const { resourceName, entries } of Object.values(catalogs ?? {})) {
      ((examples.config[domain] ??= {})[resourceName] ??= []).push(...(entries ?? []));
    }
  }
  const records = { scope, version };
  // A call that needs the visitor signed in waits on the same panel while they sign in.
  let askHere = null;
  const ask = (call) => new Promise((resolve) => (askHere ? askHere(call, resolve) : resolve(null)));
  // What each operation last sent and got back, as this page was left.
  const results = loadResults(records);
  const roles = docs.find((d) => Array.isArray(d.content?.$defs?.RoleType?.enum))?.content.$defs.RoleType.enum ?? [];
  const caller = { id: 'the-explorer', role: '' };
  const callerHeaders = () => ({
    ...(caller.id.trim() ? { 'X-Caller-Id': caller.id.trim() } : {}),
    ...(caller.role ? { 'X-Caller-Roles': caller.role } : {}),
  });

  const refreshers = [];
  const refreshAll = () => { for (const refresh of refreshers) refresh(); };

  // Who is calling: one caller for the page, set from any operation.
  const callerRows = [];
  const callerRow = () => {
    const id = Object.assign(el('input'), { type: 'text', value: caller.id, autocomplete: 'off' });
    id.setAttribute('aria-label', 'Caller id');
    const role = el('select');
    role.append(Object.assign(el('option', 'no role'), { value: '' }), ...roles.map((r) => Object.assign(el('option', r), { value: r })));
    role.value = caller.role;
    const sync = () => {
      caller.id = id.value;
      caller.role = role.value;
      for (const other of callerRows) {
        if (other.id !== id) other.id.value = caller.id;
        if (other.role !== role) other.role.value = caller.role;
      }
      refreshAll();
    };
    id.addEventListener('input', sync);
    role.addEventListener('change', sync);
    callerRows.push({ id, role });
    const row = el('div', '', 'row caller');
    const both = el('span', '', 'caller-boxes');
    both.append(id, role);
    row.append(el('label', 'Calling as'), both);
    return row;
  };

  // ── The mock ─────────────────────────────────────────────────────────────
  let mock;
  let session;
  // Each operation's tag, shown when its call leaves the page: the site's
  // routing sends it to a real service (routing.js).
  const realTags = [];
  const markReal = () => {
    const routing = routingInUse(docs);
    for (const { tag, op } of realTags) {
      const entry = entryFor(routing, { operationId: op.operation.operationId, api: op.doc.api, domain: op.doc.domain });
      tag.hidden = !entry;
      if (!tag.hidden) tag.title = `Sent to ${destinationOf(entry)}, not answered by the mock in this page.`;
    }
  };
  const start = async ({ seed, restore }) => {
    session = await startMock({ contracts, ...records, seed, restore, standIn: inSandbox(), ask });
    mock = session.mock;
    markReal();
    await refreshPickers();
    // The control panel shows this mock, and starts it over.
    hostMock({
      ...session,
      mock: () => mock,
      restart: ({ seed: again }) => start({ seed: again, restore: false }),
      // Routing changed: the same records and stubs, on a mock that takes it.
      reroute: () => start({ seed: session.seeded, restore: true }),
      // The control panel changed the mock: a record may have come or gone.
      changed: refreshPickers,
    });
  };

  const send = (method, path, { body, type = 'application/json', headers = {} } = {}) => mock.fetch(new Request(ORIGIN + path, {
    method,
    headers: { ...callerHeaders(), ...(body !== undefined ? { 'Content-Type': type } : {}), ...headers },
    body,
  }));

  /** The events the mock sent since a moment, oldest first. */
  const eventsSince = async (since) => {
    try {
      const response = await send('GET', `/platform/events?start=${encodeURIComponent(since)}&sort=time&limit=100`);
      if (!response.ok) return [];
      return (await response.json())?.items ?? [];
    } catch { return []; }
  };

  // ── Comboboxes ───────────────────────────────────────────────────────────
  // A parameter with choices — an enum's values, the records held under a
  // path — is a combobox (combobox.js). A record shows its status and
  // when it was created, fields every resource has, and typing matches those
  // too. Held records change only when something is sent, so every list is
  // read again after each send and when the mock starts, ready before it opens.
  const comboboxes = [];
  const refreshPickers = () => Promise.all(comboboxes.map((refresh) => refresh()));
  const createdText = (time) => {
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) return '';
    const today = date.toDateString() === new Date().toDateString();
    return `created ${today ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  };
  /** Make a box a combobox; choicesOf gives its choices, and what it says while there are none. Returns how to read them again. */
  const withPicker = (row, box, choicesOf) => {
    const { setChoices } = combobox(box, { none: 'No records yet. Create one first.' });
    const refresh = async () => {
      const got = await choicesOf();
      if (Array.isArray(got)) setChoices(got); else setChoices(got.choices, got.none);
    };
    comboboxes.push(refresh);
    return refresh;
  };

  /**
   * The values a path parameter can take: the records the mock holds under
   * the path before it, newest first, each with its status and when it was
   * created. None, until every id in that path has a value.
   *
   * @param {{ prefix: string, missing: string|null }} under - The path before it, and the first id in it with no value
   * @param {string} name - The parameter
   */
  const heldUnder = async ({ prefix, missing }, name) => {
    if (missing) return { choices: [], none: `Fill in ${missing} first.` };
    try {
      const response = await send('GET', `${prefix}?limit=100`);
      if (!response.ok) return [];
      const items = (await response.json())?.items ?? [];
      return items.map((record) => ({
        value: record?.[name] ?? record?.id,
        detail: [record?.status, record?.createdAt ? createdText(record.createdAt) : ''].filter(Boolean).join('   '),
      })).filter((choice) => choice.value);
    } catch { return []; }
  };

  // ── Each operation ───────────────────────────────────────────────────────
  for (const holder of holders) {
    const op = operationFor(docs, holder.dataset.tryFile, holder.dataset.tryOp);
    const body = holder.querySelector('details > div');
    // The request, its code and its response go in the column beside the docs.
    const side = holder.querySelector('.op-side') ?? body;
    // Ahead of the documented responses, which Try it mode hides.
    const place = (node) => {
      const responses = side.querySelector(':scope > .responses-section');
      if (responses) responses.before(node); else side.append(node);
    };
    // The request's form, ahead of the code samples it fills in, as the docs place them.
    const placeForm = (node) => {
      const samples = side.querySelector(':scope > .code-samples');
      if (samples) samples.before(node); else place(node);
    };
    if (!op || !body) continue;
    // With Try it on, the Try it view, its docs folded under the description.
    tryView(holder);


    // The parameters whose values the client exports as a constant.
    const constants = new Map(); // "in:name" → { name, values }
    for (const declared of [...(op.item?.parameters ?? []), ...(op.operation.parameters ?? [])]) {
      const param = local(op.doc, declared);
      const constant = enumConstantOf(op.doc, param);
      if (constant) constants.set(`${param.in}:${param.name}`, constant);
    }

    // A box for each parameter, in the order the docs list them.
    const values = new Map(); // "in:name" → input
    const pickers = new Map(); // a path parameter's name → how to read its records again
    const form = el('div', '', 'try-params');
    for (const param of holder.querySelectorAll('.param[data-param]')) {
      // Not refilled by the browser on a reload, which starts fresh.
      const box = Object.assign(el('input'), { type: 'text', autocomplete: 'off' });
      const label = el('label', param.dataset.param);
      label.append(el('span', param.dataset.in));
      // Its description, from the docs, on hovering over its name.
      const described = param.querySelector('.fdesc')?.textContent.trim();
      if (described) label.title = described;
      const row = el('div', '', 'row');
      row.append(label, box);
      const constant = constants.get(`${param.dataset.in}:${param.dataset.param}`);
      if (constant) {
        // One of the enum's values, offered as they are.
        withPicker(row, box, () => constant.values.map((value) => ({ value, detail: '' })));
        box.placeholder = param.hasAttribute('data-required') ? 'type or pick one' : 'optional';
      } else if (param.dataset.in === 'path') {
        // The records the mock holds there, newest first.
        const name = param.dataset.param;
        pickers.set(name, withPicker(row, box, () => heldUnder(prefixFor(name), name)));
        box.placeholder = 'an id, or pick one';
      } else if (param.dataset.param.toLowerCase() === 'idempotency-key') {
        box.value = crypto.randomUUID();
      } else {
        box.placeholder = param.hasAttribute('data-required') ? 'required' : 'optional';
      }
      form.append(row);
      values.set(`${param.dataset.in}:${param.dataset.param}`, box);
    }
    form.prepend(el('h4', values.size ? 'Parameters' : 'Request', 'op-h'), callerRow());
    placeForm(form);
    const pathNames = [...op.path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    const pathBox = (name) => values.get(`path:${name}`);
    /** The path before a parameter, with the ids in it filled in, and the first of them with no value. */
    function prefixFor(name) {
      let missing = null;
      const prefix = op.path.slice(0, op.path.indexOf(`/{${name}}`))
        .replace(/\{([^}]+)\}/g, (_, n) => {
          const value = pathBox(n)?.value.trim() ?? '';
          if (!value) missing ??= n;
          return encodeURIComponent(value);
        });
      return { prefix, missing };
    }
    // The records under an id change with it: read the lists after it again.
    pathNames.forEach((name, i) => pathBox(name)?.addEventListener('change', () => {
      for (const later of pathNames.slice(i + 1)) pickers.get(later)?.();
    }));

    // An editor above the request body's schema.
    let bodyBox = null;
    let fillFromRecord = async () => {};
    const section = holder.querySelector('.request-body-section');
    const bodies = startingBodies(docs, examples, op);
    if (section && bodies.length > 0) {
      const editor = el('div', '', 'try-body');
      // The body is edited where the code below shows it; this holds its text.
      bodyBox = el('textarea');
      bodyBox.hidden = true;
      if (bodies[0].fromRecord) {
        // The record the path names, refetched when the path changes, unless
        // the body has been edited since it was last filled.
        let filled = bodyBox.value = '{}';
        fillFromRecord = async () => {
          if (!mock || bodyBox.value !== filled) return;
          if (pathNames.some((name) => !pathBox(name)?.value.trim())) return;
          const path = op.path.replace(/\{([^}]+)\}/g, (_, n) => encodeURIComponent(pathBox(n).value.trim()));
          try {
            const response = await send('GET', path);
            if (!response.ok || bodyBox.value !== filled) return;
            filled = bodyBox.value = JSON.stringify(trimmed(await response.json(), bodies[0].fields), null, 2);
            refresh();
          } catch { /* left as it is */ }
        };
        for (const name of pathNames) pathBox(name)?.addEventListener('change', fillFromRecord);
      } else {
        bodyBox.value = JSON.stringify(bodies[0].value ?? {}, null, 2);
      }
      const row = el('div', '', 'pick');
      if (bodies.length > 1) {
        const pick = el('select');
        pick.append(...bodies.map((example, i) => Object.assign(el('option', example.name), { value: String(i) })));
        pick.onchange = () => { bodyBox.value = JSON.stringify(bodies[Number(pick.value)].value ?? {}, null, 2); };
        row.append(el('span', 'Example'), pick);
      }
      if (row.childElementCount) editor.append(row);
      editor.append(bodyBox);
      if (editor.childElementCount) placeForm(editor);
    }

    // The request the form describes, read the same way for Send and the snippets.
    const requestFor = ({ placeholders = false } = {}) => {
      const path = {};
      const query = {};
      const headers = { ...callerHeaders() };
      for (const name of pathNames) {
        const value = pathBox(name)?.value.trim();
        path[name] = value || (placeholders ? `<${name}>` : '');
      }
      for (const [key, box] of values) {
        const where = key.slice(0, key.indexOf(':'));
        const name = key.slice(key.indexOf(':') + 1);
        if (!box.value.trim()) continue;
        if (where === 'query') query[name] = box.value.trim();
        if (where === 'header') headers[name] = box.value.trim();
      }
      return { template: op.path.slice(basePathOf(op.doc).length), path, query, headers, body: bodyBox ? bodyBox.value : undefined, type: mediaTypeOf(op) };
    };

    // The operation's code samples, as the docs show them, filled in with
    // the request the form describes (fill-sample.js), from this
    // environment's contracts, whose addresses its release filled in. With
    // none, a block for Send alone.
    const samples = op.operation['x-codeSamples'] ?? [];
    let code = side.querySelector(':scope > .code-samples');
    if (!code) {
      code = el('div', '', 'try-code');
      place(code);
    }
    const sampleOf = (pre) => samples.filter((sample) => sample.lang === pre.dataset.lang)[Number(pre.dataset.sample)];
    const pres = [...code.querySelectorAll('pre')].filter(sampleOf);
    const button = el('button', 'Send', 'send');
    const required = new Set([...(op.item?.parameters ?? []), ...(op.operation.parameters ?? [])]
      .map((declared) => local(op.doc, declared)).filter((param) => param?.required).map((param) => `${param.in}:${param.name}`));
    const valuesNow = () => Object.fromEntries([...values].map(([key, box]) => [key, box.value.trim()]));
    // curl sends who's calling, as Send does, and a token where the call
    // leaves the page for a service that needs one: the reader's own, from
    // their shell, never the one this tab holds.
    const credentialLines = (sample) => {
      if (sample.lang !== 'curl') return [];
      const routed = entryFor(routingInUse(docs), { operationId: op.operation.operationId, api: op.doc.api, domain: op.doc.domain });
      return [
        ...Object.entries(callerHeaders()).map(([name, value]) => `  -H ${shellQuote(`${name}: ${value}`)}`),
        ...(routed && schemeFor(op.doc, op.operation, docs) ? ['  -H "Authorization: Bearer $ACCESS_TOKEN"'] : []),
      ];
    };
    const filledFor = (sample, body) => fillSample(sample, { values: valuesNow(), required, headerLines: credentialLines(sample), ...body });
    // Tried, the body in a sample is where it's edited: the text around it
    // follows the form, and the body itself is redrawn only when it isn't
    // being typed in.
    const MARK = '\u0000body\u0000';
    const editors = new Map(); // pre → the body's place in it
    const indentIn = (text) => text.split('\n').find((line) => line.includes(MARK))?.match(/^\s*/)[0] ?? '';
    const refresh = () => {
      for (const pre of pres) {
        const sample = sampleOf(pre);
        // What Copy copies: the body written in, escaped for the language.
        pre.dataset.copy = filledFor(sample, bodyBox ? { body: bodyBox.value } : {});
        const marked = bodyBox ? filledFor(sample, { bodyMark: MARK }) : null;
        if (!marked?.includes(MARK)) {
          pre.textContent = pre.dataset.copy;
          continue;
        }
        const [before, after] = marked.split(MARK);
        const indent = indentIn(marked);
        let edit = editors.get(pre);
        if (!edit) {
          edit = el('span', '', 'body-edit');
          edit.contentEditable = trying() ? 'plaintext-only' : 'false';
          edit.spellcheck = false;
          edit.addEventListener('input', (event) => {
            event.stopPropagation();
            bodyBox.value = edit.textContent.split('\n').map((line, i) => (i && line.startsWith(indent) ? line.slice(indent.length) : line)).join('\n');
            try { JSON.parse(bodyBox.value); edit.classList.remove('invalid'); } catch { edit.classList.add('invalid'); }
            refresh();
          });
          editors.set(pre, edit);
        }
        if (document.activeElement !== edit) edit.textContent = bodyBox.value.split('\n').join(`\n${indent}`);
        if (edit.parentNode !== pre) pre.replaceChildren(document.createTextNode(before), edit, document.createTextNode(after));
        else { pre.firstChild.textContent = before; pre.lastChild.textContent = after; }
      }
    };
    holder.addEventListener('input', refresh);
    holder.addEventListener('change', refresh);
    refreshers.push(refresh);
    // Where a call that needs the visitor signed in asks them to.
    const askBox = el('div');
    place(askBox);

    // Send, inside the code block, and what came back as the first of the
    // response tabs, beside the documented ones.
    const foot = el('div', '', 'foot');
    const real = Object.assign(el('span', 'Real service', 'real'), { hidden: true });
    realTags.push({ tag: real, op });
    foot.append(real, button);
    code.append(foot);
    const showSent = (tabText, ok, content) => {
      const key = 'sent';
      let section = holder.querySelector('.op-side > .responses-section');
      if (!section) {
        section = el('div', '', 'op-section responses-section');
        section.append(el('h4', 'Responses', 'op-h'), el('div', '', 'resp-tabs'));
        side.append(section);
      }
      const tabs = section.querySelector('.resp-tabs');
      let tab = tabs.querySelector(`.resp-tab[data-resp="${key}"]`);
      let panel = section.querySelector(`.resp-panel[data-resp="${key}"]`);
      if (!tab) {
        tab = Object.assign(el('button', '', 'resp-tab sent'), { type: 'button' });
        tab.dataset.resp = key;
        tabs.prepend(tab);
        panel = el('div', '', 'resp-panel');
        panel.dataset.resp = key;
        tabs.after(panel);
      }
      tab.textContent = tabText;
      tab.classList.toggle('resp-ok', ok);
      tab.classList.toggle('resp-bad', !ok);
      panel.replaceChildren(...content);
      for (const other of tabs.querySelectorAll('.resp-tab')) other.classList.toggle('on', other === tab);
      for (const other of section.querySelectorAll('.resp-panel')) other.hidden = other !== panel;
    };
    // A response, as Send shows it. What the call set off is in the control
    // panel's activity log; a link under the response opens it at this send.
    const showResult = ({ status, statusText, ok, ms, headers, shown, streaming, events, since }) => {
      const headerList = el('div', '', 'sent-headers');
      for (const [name, value] of headers) headerList.append(el('div', `${name}: ${value}`));
      const count = events?.length ?? 0;
      const activity = el('p', count ? `Set off ${count} event${count === 1 ? '' : 's'} · ` : '', 'sent-activity');
      const link = Object.assign(el('a', 'see in Activity'), { href: '#' });
      link.onclick = (event) => { event.preventDefault(); showInActivity(since); };
      activity.append(link);
      showSent(String(status), ok, [
        el('div', `${status}${statusText ? ` ${statusText}` : ''} · ${ms} ms`, `sent-status ${ok ? 'ok' : 'bad'}`),
        ...(since ? [activity] : []),
        headerList,
        el('pre', streaming ? `${shown || '(nothing yet)'}\n\n(a stream: shown for its first ${STREAM_MS / 1000} seconds, then closed)` : (shown || '(no body)'), 'sent-body'),
      ]);
    };
    button.onclick = async () => {
      if (!mock) return;
      button.disabled = true;
      askBox.replaceChildren();
      askHere = (call, done) => askBox.append(signInPrompt({
        call,
        signIn: () => signIn(call.scheme, records),
        done: (token) => { mockChanged(); done(token); },
      }));
      try {
        const request = requestFor();
        const path = op.path.replace(/\{([^}]+)\}/g, (_, n) => encodeURIComponent(request.path[n] ?? ''));
        const query = new URLSearchParams(request.query);
        const started = performance.now();
        const sentAt = new Date().toISOString();
        // Logged for Activity, under the time it was logged at.
        let loggedAt = sentAt;
        const sending = loggedFetch((sent) => mock.fetch(sent), records, { logged: (entry) => { loggedAt = entry.time; } });
        const response = await sending(new Request(ORIGIN + (query.size ? `${path}?${query}` : path), {
          method: op.method,
          headers: { ...callerHeaders(), ...(request.body !== undefined ? { 'Content-Type': request.type ?? 'application/json' } : {}), ...request.headers },
          body: request.body,
        }));
        const ms = Math.round(performance.now() - started);
        // What the call set off: the events it caused, and what reacted to
        // them. A GET changes nothing, so it sets off nothing.
        const events = op.method !== 'GET' && response.ok ? await eventsSince(sentAt) : null;
        // A stream doesn't end, so show what arrives in its first seconds.
        const streaming = (response.headers.get('content-type') ?? '').includes('text/event-stream');
        const text = streaming ? await firstOf(response, STREAM_MS) : await response.text();
        let shown = text;
        let returned = null;
        try { returned = JSON.parse(text); shown = JSON.stringify(returned, null, 2); } catch { /* not JSON */ }
        // A call that publishes an event returns it, and it heads what followed,
        // though its time may be before the call was sent.
        const returnedEvent = events && returned?.specversion && returned.id ? returned.id : undefined;
        if (returnedEvent && !events.some((event) => event.id === returnedEvent)) events.unshift(returned);
        const result = {
          status: response.status, statusText: response.statusText, ok: response.ok, ms, headers: [...response.headers], shown, streaming, events,
          since: loggedAt,
          returnedEvent,
        };
        showResult(result);
        // Kept for coming back to this page, with what was sent.
        if (holder.id) {
          results[holder.id] = { params: Object.fromEntries([...values].map(([k, box]) => [k, box.value])), body: bodyBox?.value, result };
          results.$last = holder.id;
          saveResults(records, results);
          // The address names the call last sent, so the browser's Back from
          // wherever its result leads comes back to it.
          history.replaceState(history.state, '', `${location.href.replace(/#.*$/, '')}#${holder.id}`);
        }
        // A request can register, remove or use up a stub; the next page keeps what's left.
        await session.keep();
        mockChanged();
        // What was sent may have made or removed a record a list offers.
        await refreshPickers();
        // A key used is spent: the next send gets a fresh one, unless typed over.
        const key = [...values].find(([k]) => k.toLowerCase() === 'header:idempotency-key')?.[1];
        if (key) key.value = crypto.randomUUID();
        refresh();
      } catch (error) {
        showSent('Error', false, [el('div', `Not sent: ${error.message}`, 'sent-status bad')]);
        mockChanged();
      } finally {
        button.disabled = false;
      }
    };

    // Coming back to the page: as it was left, open, with what was sent and what came back.
    const kept = holder.id ? results[holder.id] : null;
    if (kept?.result) {
      for (const [k, value] of Object.entries(kept.params ?? {})) { const box = values.get(k); if (box) box.value = value; }
      if (bodyBox && typeof kept.body === 'string') bodyBox.value = kept.body;
      showResult(kept.result);
      const details = holder.querySelector('details');
      if (details) details.open = true;
      refresh();
    }
  }
  refreshAll();
  // Results put back open push what's below them down, so once they're in,
  // go again to where the address points, or else where the last request was sent.
  if (Object.keys(results).length) {
    const named = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const back = named ?? (results.$last ? document.getElementById(results.$last) : null);
    if (back) requestAnimationFrame(() => back.scrollIntoView({ block: 'start' }));
  }

  await start({ seed: true, restore: true });
}
