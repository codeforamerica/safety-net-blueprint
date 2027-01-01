---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** An error is now a Problem Details document (RFC 9457), `application/problem+json`: where you read `message`, read `detail`; it also has `type`, a URL for its kind of problem, `title` and `status`, and keeps `code` and `details`. A failed call a state machine catches has `detail` in place of `message` too (`$error.detail`). `extract(docs, 'problems')` gives each code's type, title, meaning and statuses. (#603)
