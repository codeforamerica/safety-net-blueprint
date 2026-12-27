---
description: "The sign-in return page hands what the provider sent only to a page of its own site; to anything else, such as a copy opened from disk, it will show the code to paste"
status: accepted
---

# Sign-in hands a code only to its own site

## Context and Problem Statement

Any website can open a portal's sign-in return page, so the page has to decide which pages it hands a sign-in code to. This record decides that. The first half, handing a code only to the portal's own site, is built; showing the code to anything else isn't yet.

Signing in opens the provider's page in a popup, which returns to the portal's `sign-in-return.html` with a code (or, in OAuth's implicit flow, a token). The return page passes it to the page that opened the popup, which exchanges the code for a token.

A portal signs in as a public client, an app that can't keep a secret because its code runs in the visitor's browser. It uses OAuth's authorization code flow with PKCE (Proof Key for Code Exchange): the page that starts a sign-in makes a one-time secret, and only that secret can exchange the code. PKCE ties a code to the page that started the sign-in, not to the person who signs in. So an attacker's page can start a sign-in with a secret of its own, open the popup, and have a visitor finish it, without a password prompt if the visitor is already signed in to the provider. If the return page hands the code to whatever opened it, the attacker's page gets a code it can exchange for the visitor's token.

A copy of the portal opened from disk is also a page on another origin. Its origin is `null`, and any website can give a page of its own that origin by loading it in a sandboxed iframe. So the return page can't tell a copy on disk from an attacker's page.

## Decision Drivers

- [RFC 10017, OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017), section 6.3.3.3: when an OAuth response passes between windows with `postMessage`, "both the initiator origin and receiver origin of a postMessage MUST be verified". [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700), section 4.17, covers these attacks. [PKCE (RFC 7636)](https://www.rfc-editor.org/rfc/rfc7636) doesn't: it protects a code someone intercepts, not one issued to a page that started the sign-in itself.
- A page can read another window's location only when that window is on its own origin, and no other site can fake that. It's how the return page can tell its own site from any other opener.
- Downloading a portal to open from disk is planned, and a copy on disk should be able to sign in.

## Considered Options

- **A. Hand the code to whatever opened the return page.** A copy on disk signs in with one click. Any website can get a visitor's token.
- **B. Hand the code only to a page of the same site.** Stops the attack above, and signing in on the hosted portal stays one click. A copy on disk can't sign in.
- **C. ✓ Hand the code automatically only to a page of the same site, and show it to anything else.** Its own site gets the code, as in B. For any other opener, a copy on disk or another website, the return page sends nothing and shows the code instead, with "Paste this into the portal you're signing in from". The copy on disk takes the pasted code and exchanges it with its own secret.

## Decision Outcome

Chosen option: C. It stops the attack for every portal, keeps signing in on the hosted portal to one click, and still lets a copy on disk sign in, with one paste. An attacker's page can still start a sign-in, but the code appears on the visitor's screen, not in the attacker's page.

### Consequences

- Showing a code to paste is OAuth's "out-of-band" pattern, which Google [deprecated in 2022](https://developers.googleblog.com/2022/02/making-oauth-flows-safer.html) because it "poses a remote phishing risk": people can be talked into pasting a code into the wrong page. The return page says plainly where the code goes.
- A copy on disk exchanges the code from origin `null`, so it can sign in only with providers whose token endpoint allows that origin. Cognito's did when tested in December 2026. Which other providers allow it, such as Okta, Auth0 and Entra ID, is unverified: check the provider's CORS rules for its token endpoint.
- A copy on disk will return through the hosted site's `sign-in-return.html`, set by a return address setting, so once that's built the hosted page has to stay where it is and keep showing codes, for older copies too.
- A copy served on `localhost` instead, with `localhost`'s return address registered with the provider, has an origin of its own, so signing in takes one click, as on the hosted portal.

## More Information

Built: the return page calls `postMessage` with target origin `'/'`, which means its own origin only (`src/lib/control-panel.js`), and the opener checks the sender's origin (`src/try-it/sign-in.js`). The browser delivers the code only to a page of the same site, and any other opener gets nothing.

Not built: showing the code to any other opener, the return address setting for a copy on disk, and the box to paste the code into. They come with downloading a portal to use from disk.

From [Explorer Portal](../guides/explorer-portal.md#signing-in).
