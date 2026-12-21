/**
 * Who is signed in, for the browser tab, in each environment: the token
 * signing in kept (sign-in.js), which the top bar on every page reads
 * (top-bar.js). A reload forgets it, as it does the records.
 */

/** What a token is kept under, before the environment's scope (environments.js, environmentScope). */
const keyFor = (scope) => `blueprint-mock-sign-in:${scope}`;

/** The event fired whenever someone signs in or out, for what shows who. */
export const SIGNED_IN_EVENT = 'blueprint-sign-in';

/** Who is signed in, for the tab: `{ accessToken, name, expiresAt }`, or null. */
export function signedIn({ scope }) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(keyFor(scope)) ?? 'null');
    if (!kept?.accessToken) return null;
    if (kept.expiresAt && Date.parse(kept.expiresAt) <= Date.now()) return null;
    return kept;
  } catch { return null; }
}

/** Sign out, for the tab. */
export function signOut({ scope }) {
  try { sessionStorage.removeItem(keyFor(scope)); } catch { /* nothing kept */ }
  dispatchEvent(new Event(SIGNED_IN_EVENT));
}

/** Keep the token signing in got, for the tab. */
export function keepSignIn({ scope }, token) {
  try { sessionStorage.setItem(keyFor(scope), JSON.stringify(token)); } catch { /* kept for this page only */ }
  dispatchEvent(new Event(SIGNED_IN_EVENT));
}
