---
"@codeforamerica/blueprint-core": minor
---

Before, an API's inline example that didn't match its schema, such as `ApplicationExample1` missing a required field, was caught only when the mock server started, and one a set's overlay made wrong, by narrowing a field a package's example uses, wasn't caught at all. Now `validate` reports the first as an `invalid-example` error naming the example and the field, and `build` stops on the second, naming the example and the overlay to change it with. (#565)
