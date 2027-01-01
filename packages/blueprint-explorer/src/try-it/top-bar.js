/**
 * The top bar on every page of a portal, as a developer portal keeps where
 * calls go in its header: the environment picker, when there's more than one;
 * who's signed in, with Sign in or Sign out, when the picked one's calls need
 * it; and its notice across the top of the page, if its portal settings give
 * one (portal-settings.yaml), in its type's colors (lib/theme.js), the label
 * and the text as GOV.UK's phase banner has them.
 *
 * The portal bundles it into environments.js, after the list it reads
 * (lib/environment-script.js), so it runs on every page, where that script
 * is, without the mock. Signing in loads the mock's runtime, as Try it does.
 */

import { CHOSEN, SWITCHING, environmentScope } from './environments.js';
import { signedIn, signOut, SIGNED_IN_EVENT } from './signed-in.js';

/** The site's root, from environments.js, which is there; and the mock's folder, the scope every environment's is under. */
let root;
let scope;

const el = (tag, text = '', attributes = {}) => Object.assign(document.createElement(tag), text ? { textContent: text } : {}, attributes);

/** The environments the site lists, and the one picked for the tab, or the first. */
function picked() {
  const listed = globalThis.BlueprintExplorer?.environments ?? [];
  let name = null;
  try { name = sessionStorage.getItem(CHOSEN + scope); } catch { /* the first, then */ }
  return { listed, chosen: listed.find((environment) => environment.name === name) ?? listed[0] };
}

/** The picker, labeled: picking one reloads the page in it, each keeping its own records. */
function picker(listed, chosen) {
  const select = el('select', '', { id: 'environment-picker', title: 'Where calls are sent. Each environment keeps its own records.' });
  for (const { name } of listed) select.append(new Option(name, name));
  select.value = chosen.name;
  select.onchange = () => {
    try {
      sessionStorage.setItem(CHOSEN + scope, select.value);
      // A switch, not a reload: what's saved for each environment stays (lib/control-panel.js).
      sessionStorage.setItem(SWITCHING + scope, '1');
    } catch { /* this page only */ }
    location.reload();
  };
  const label = el('label', 'Environment ', { id: 'environment-label' });
  label.append(select);
  return label;
}

/** Load the mock's runtime, BlueprintMock, unless the page has it. */
const runtime = () => (globalThis.BlueprintMock ? Promise.resolve() : new Promise((resolve, reject) => document.head.append(
  el('script', '', { src: new URL('mock/mock.js', root).href, onload: resolve, onerror: reject }))));

/** Who's signed in in the picked environment, with Sign in or Sign out. */
function signIn(chosen, redraw) {
  const where = { scope: environmentScope(scope, chosen.name) };
  const who = signedIn(where);
  const box = el('span', '', { id: 'environment-sign-in' });
  const said = el('span', who ? `Signed in as ${who.name}` : 'Not signed in', { className: 'who' });
  const button = el('button', who ? 'Sign out' : 'Sign in', { type: 'button' });
  button.onclick = async () => {
    if (who) { signOut(where); return; }
    button.disabled = true;
    try {
      await runtime();
      await globalThis.BlueprintMock.signInFromHeader(await globalThis.BlueprintMock.inEnvironment({ scope }));
    } catch (error) {
      said.textContent = `Not signed in: ${error.message}.`;
      button.disabled = false;
      return;
    }
    redraw();
  };
  box.append(said, button);
  return box;
}

/** The picked one's notice, across the top of the page. */
function notice({ type, label, html }) {
  const strip = el('div', '', { className: 'site-notice' });
  strip.setAttribute('role', 'note');
  strip.dataset.type = type;
  if (label) strip.append(el('strong', label));
  strip.insertAdjacentHTML('beforeend', html);
  return strip;
}

const STYLE = `
  #environment-picker, #environment-sign-in button { font: 600 var(--text-xs) var(--font-sans); color: #fff; background: var(--color-primary);
    border: 1px solid rgba(255,255,255,.3); border-radius: 4px; padding: 2px 6px; cursor: pointer; }
  #environment-label { display: inline-flex; align-items: center; gap: 6px; font: var(--text-xs) var(--font-sans); color: var(--color-secondary-light); }
  #environment-sign-in { display: inline-flex; align-items: center; gap: 8px; font: var(--text-xs) var(--font-sans); }
  #environment-sign-in .who { color: var(--color-secondary-light); }
  #environment-sign-in button:disabled { opacity: .5; cursor: default; }
  .site-notice { padding: .45rem 1rem; font: var(--text) var(--font-sans); color: var(--color-base); }
  .site-notice strong { display: inline-block; margin-right: .6rem; padding: 0 .45rem; border-radius: 3px; font-size: var(--text-xs);
    text-transform: uppercase; letter-spacing: .03em; color: #fff; }
  .site-notice[data-type="info"] { background: var(--color-info-lighter); border-bottom: 2px solid var(--color-info); }
  .site-notice[data-type="info"] strong { background: var(--color-info); }
  .site-notice[data-type="warning"] { background: var(--color-warning-lighter); border-bottom: 2px solid var(--color-warning); }
  .site-notice[data-type="warning"] strong { background: var(--color-warning); color: var(--color-base); }
  .site-notice[data-type="emergency"] { background: var(--color-emergency); color: #fff; }
  .site-notice[data-type="emergency"] strong { background: #fff; color: var(--color-emergency); }
`;

function draw() {
  const { listed, chosen } = picked();
  if (!chosen) return;
  const controls = document.querySelector('.page-controls');
  if (controls) {
    for (const old of controls.querySelectorAll('#environment-label, #environment-sign-in')) old.remove();
    // Sign-in after the picker, beside the environment it's for.
    if (chosen.signIn) controls.prepend(signIn(chosen, draw));
    if (listed.length > 1) controls.prepend(picker(listed, chosen));
  }
  if (chosen.notice && !document.querySelector('.site-notice')) document.body.prepend(notice(chosen.notice));
}

// Only where there's a page: the list is read without one too, as its tests do.
if (typeof document !== 'undefined') {
  root = new URL('./', document.currentScript.src).href;
  scope = new URL('mock/', root).href;
  document.head.append(el('style', STYLE));
  draw();
  addEventListener(SIGNED_IN_EVENT, draw);
}
