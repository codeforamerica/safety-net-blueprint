---
"@codeforamerica/blueprint-core": minor
---

Before, an OpenAPI document or state machine whose content couldn't be read as one was skipped by the checks that read its model, or stopped `validate` with an exception. Now `validate` reports it as `unreadable-model` on that file and goes on to report everything else. (#581)
