---
"@codeforamerica/blueprint-explorer": minor
---

A site can now leave out what it does not need: a section with `sections.NAME.hide: true` in the Explorer's settings, such as `sections: { playground: { hide: true } }`, a domain with `domains.NAME.hide: true`, and one resource of a domain with `domains.NAME.resources.NAME.hide: true`, such as `domains: { platform: { resources: { metrics: { hide: true } } } }` for a developer portal whose services declare no metrics. What is hidden is not in the site, the menu or the home page, and links to it show as plain text. `sections.overview.package-details: false` leaves out what each domain's overview says about its package, for a site for the services' callers.
