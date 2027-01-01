/**
 * Try it, on the pages of a built explorer that send to the mock: an API
 * reference page with operations, each ready to send once the site has
 * somewhere to send to.
 *
 * Added once every page is built, to each one, rather than to each page
 * template: the explorer's pages come from several of them. The Scenarios
 * page runs a mock of its own, and a ruleset's page works its rules out
 * itself (rules-docs). Every page starts the mock's records over when it's
 * reloaded, as a page running the mock does (try-it/records.js): a reload
 * anywhere starts again from the sample records.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { pagesUnder } from './paths.js';
import { SWITCHING } from '../try-it/environments.js';

const MARK = '<!-- the mock: control panel -->';

/**
 * Forgetting what pages left for the next, on a reload: the keys records.js
 * keeps the mock's records, stubs and each page's results under, and
 * routing.js the server chosen in the page,
 * sign-in.js who is signed in,
 * and activity.js the requests Try it sent, for every environment
 * (try-it/environments.js). Switching environments reloads the page too, so it
 * says so first, and nothing is forgotten then.
 */
const resetOnReload = (root) => `
<script>
(() => {
  let reloaded = false;
  try { reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload'; } catch { /* not known */ }
  const scope = new URL('${root}mock/', location.href).href;
  try {
    if (sessionStorage.getItem(${JSON.stringify(SWITCHING)} + scope)) {
      sessionStorage.removeItem(${JSON.stringify(SWITCHING)} + scope);
      // A switch, not a reload: the records go on (try-it/records.js reads this).
      document.documentElement.dataset.environmentSwitched = '';
      return;
    }
  } catch { /* not switching */ }
  if (!reloaded) return;
  // Each environment's keys have its name after the scope (scope#name).
  const ours = (key, kind) => key === \`\${kind}:\${scope}\` || key.startsWith(\`\${kind}:\${scope}#\`);
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (['blueprint-mock-records', 'blueprint-mock-stubs', 'blueprint-mock-server', 'blueprint-mock-sign-in', 'blueprint-mock-activity'].some((kind) => ours(key, kind))
        || key.startsWith(\`blueprint-try-results:\${scope}\`)) sessionStorage.removeItem(key);
    }
  } catch { /* nothing saved */ }
})();
</script>`;

/**
 * Try it and what it runs, for a page `root` away from the explorer's top:
 * '' for index.html, '../' for a page in a folder.
 *
 * A page that sends to the mock has each operation ready to send, its form
 * beside its docs, as Stripe and ReadMe do: Try it is on from the start, with
 * nothing to turn on, once the site has somewhere to send to. The Activity
 * panel opens only from the link beside an answer (try-it/control-panel.js).
 *
 * @param {string} root
 */
const launcher = (root) => `
<script>
(() => {
  const root = new URL('${root}', location.href);
  const scope = new URL('mock/', root).href;
  const load = (src) => new Promise((resolve, reject) => document.head.append(
    Object.assign(document.createElement('script'), { src, onload: resolve, onerror: reject })));
  // A page that runs the mock has it loading already; any other loads it now.
  const ready = () => {
    if (globalThis.BlueprintMock) return Promise.resolve();
    if (document.querySelector('script[src$="mock/mock.js"]')) {
      return new Promise((resolve) => (document.readyState === 'complete' ? resolve() : addEventListener('load', resolve)));
    }
    return load(new URL('mock/mock.js', root).href);
  };
  document.documentElement.dataset.tryIt = 'off';
  // Wait until every script on the page has run: environments.js, which lists
  // the environments, comes after this one. A site with none, the
  // documentation alone, has nothing to try.
  const settle = () => {
    if (!globalThis.BlueprintExplorer?.environments?.length) return;
    document.documentElement.dataset.tryIt = 'on';
    // In the environment the reader picked, as released (try-it/environments.js).
    // The forms only: the Activity panel opens from the "see it" link beside an answer.
    ready().then(() => BlueprintMock.inEnvironment({ scope })).then((site) => BlueprintMock.setTryIt(true, site, { panel: false }));
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', settle, { once: true });
  else settle();
})();
</script>`;

/** A page that asks to be left as it is, such as a stand-in sign-in page a site adds. */
const OPT_OUT = /<meta\s+name="blueprint-try-it"\s+content="off"/;

/** A page that sends to the mock: one with an operation (api-reference.js). */
const SENDS = /id="op-/;

/** The page the sign-in popup returns to: it hands what it was given to the page that opened it. */
export const SIGN_IN_RETURN = 'sign-in-return.html';
const signInReturn = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="blueprint-try-it" content="off"><title>Signing in</title></head>
<body><p>Signing in…</p>
<script>
// The provider sent the visitor here, with a token or a code after # or ?.
// The page that opened this window finishes signing in (try-it/sign-in.js).
// Only a page of this site gets it: any site can open this page, and a code
// handed to another site could be traded for the visitor's token.
if (window.opener) window.opener.postMessage({ blueprintSignIn: { hash: location.hash.slice(1), search: location.search.slice(1) } }, '/');
window.close();
</script>
</body></html>
`;

/**
 * Put Try it on the pages of a built explorer that send to the mock, and
 * starting over on a reload on every page, where they haven't them yet.
 * Nothing to do when the explorer was built without the mock.
 *
 * @param {string} contentDir - The built explorer
 */
export function addControlPanel(contentDir) {
  if (!existsSync(join(contentDir, 'mock', 'mock.js'))) return;
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(MARK) || !html.includes('</body>') || OPT_OUT.test(html)) continue;
    const parts = relative(contentDir, page).split(sep);
    const root = '../'.repeat(parts.length - 1);
    const added = MARK + resetOnReload(root) + (SENDS.test(html) ? launcher(root) : '');
    const at = html.lastIndexOf('</body>');
    writeFileSync(page, `${html.slice(0, at)}${added}\n${html.slice(at)}`);
  }
}

/**
 * The page the sign-in popup returns to, for a portal with an environment
 * whose portal settings name a sign-in client (portal.js).
 *
 * @param {string} contentDir - The portal
 */
export function addSignInReturn(contentDir) {
  writeFileSync(join(contentDir, SIGN_IN_RETURN), signInReturn);
}
