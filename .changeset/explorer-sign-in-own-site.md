---
"@codeforamerica/blueprint-explorer": patch
---

Before, the page a sign-in popup returns to handed what the provider sent to whatever page opened it, so another website could open the sign-in and take a signed-in visitor's token. Now it hands it only to a page of the same site.
