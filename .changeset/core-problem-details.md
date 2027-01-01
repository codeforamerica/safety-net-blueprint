---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** An error is now a Problem Details document (RFC 9457), `application/problem+json`: where you read `message`, read `detail`; it also has `type`, a URL for its kind of problem, `title` and `status`, and keeps `code` and `details`. It may carry more members, such as `instance`, as RFC 9457 allows. A failed call a state machine catches has `detail` in place of `message` too (`$error.detail`). The codes are the platform's `problems` registry, whose ids the error's `code` takes and whose entries each have a `title` (`problems-schema.yaml`), so a set adds its own with a registry file or changes one with an overlay, and `extract(docs, 'problems')` gives each code's type, title, meaning and statuses. A registry entry's id may now be in capitals, as the codes are. (#603)
