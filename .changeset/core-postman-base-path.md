---
"@codeforamerica/blueprint-core": patch
---

Before, `generate(docs, 'postman')` named every collection "Safety Net API Collection", and left an API's base path off a request whose path began with the same word, so the tickets API's `/tickets` was requested at `/tickets`. Now the collection is named for the set's package (`@your-org/tickets API Collection`), and every request has its API's base path in front (`/tickets/tickets`).
