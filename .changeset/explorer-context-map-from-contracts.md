---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** Before, the context map drew domains, events, calls and a cross-cutting banner partly from hand-written `domains`, `events`, `apis` and `cross_cutting` settings. Now it draws each domain, the events between domains and the calls between them (from state machines' `call:` steps) from the contracts, and those settings and the banner are removed. A domain's description is its API's `info.summary`, or else the first sentence of its `info.description`.
