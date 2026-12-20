---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, the mock refused a repeated suggestion by a fingerprint of its own, keyed with `MOCK_FINGERPRINT_SECRET`. Now it refuses any record that repeats another by its resource's `x-unique-keys`, with `409` naming the record it repeats in `details`, and `MOCK_FINGERPRINT_SECRET` is gone. A record of any resource carrying a JSON Patch call to an editable composition has the patch tried before it's saved, as core's `OperationCall` describes. (#566)
