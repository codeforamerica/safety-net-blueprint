---
"@codeforamerica/blueprint-core": minor
---

Each shared error response now names the codes it can carry, such as `NotFound` with `NOT_FOUND` and `BadRequest` with `BAD_REQUEST`, `INVALID_SORT_FIELD`, `FIELD_NOT_SORTABLE` and `IDEMPOTENCY_KEY_MISSING`, so a generated client's types and the API reference say which codes each status returns. `UNSUPPORTED_MEDIA_TYPE`, which a patch in the wrong format already got, is now one of the error's codes, with an `UnsupportedMediaType` response.
